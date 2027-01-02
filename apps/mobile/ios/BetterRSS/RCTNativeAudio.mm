#import "RCTNativeAudio.h"
#import <AVFoundation/AVFoundation.h>
#import <MediaPlayer/MediaPlayer.h>
#import <UIKit/UIKit.h>

static const double kSkipBackwardSeconds = 15;
static const double kSkipForwardSeconds = 30;
static const double kSeekToleranceSeconds = 0.5;
static void *kTimeControlContext = &kTimeControlContext;
static void *kItemStatusContext = &kItemStatusContext;

static BOOL IsWebURL(NSURL *_Nullable url)
{
  NSString *scheme = url.scheme.lowercaseString;
  return url && ([scheme isEqualToString:@"http"] || [scheme isEqualToString:@"https"]);
}

static double FiniteSeconds(CMTime time)
{
  double seconds = CMTimeGetSeconds(time);
  return isfinite(seconds) && seconds > 0 ? seconds : 0;
}

// Streams one episode with AVPlayer and reports status to JS. All player work runs on the main queue.
// It holds no queue and knows nothing about items or Supabase; the JS player store owns that.
@interface RCTNativeAudio ()
@property (nonatomic, strong) AVPlayer *player;
@property (nonatomic, strong, nullable) id timeObserver;
@property (nonatomic, strong) NSMutableArray<id> *notificationObservers;
@property (nonatomic, copy) NSString *title;
@property (nonatomic, copy) NSString *artist;
@property (nonatomic, strong, nullable) MPMediaItemArtwork *artwork;
@property (nonatomic, copy, nullable) NSString *error;
// Where the item is headed: the resume point before it's ready, then each seek's target until it lands.
@property (nonatomic) double pendingSeek;
@property (nonatomic) BOOL seeking;
@property (nonatomic) NSUInteger seekToken;
@property (nonatomic) float speed;
@property (nonatomic) BOOL ended;
@property (nonatomic) BOOL wantsPlay;
// play was called but the rate is held until the item is ready and its seek has landed, so audio never starts at 0:00.
@property (nonatomic) BOOL starting;
@property (nonatomic) BOOL sessionActive;
@property (nonatomic) NSUInteger loadToken;
@end

@implementation RCTNativeAudio

RCT_EXPORT_MODULE(NativeAudio)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeAudioSpecJSI>(params);
}

- (instancetype)init
{
  if (self = [super init]) {
    _title = @"";
    _artist = @"";
    _speed = 1;
    _notificationObservers = [NSMutableArray array];
    dispatch_async(dispatch_get_main_queue(), ^{
      [self setUp];
    });
  }
  return self;
}

- (void)setUp
{
  self.player = [AVPlayer new];
  [self.player addObserver:self forKeyPath:@"timeControlStatus" options:0 context:kTimeControlContext];

  __weak RCTNativeAudio *weakSelf = self;
  self.timeObserver = [self.player addPeriodicTimeObserverForInterval:CMTimeMakeWithSeconds(1, NSEC_PER_SEC)
                                                                queue:dispatch_get_main_queue()
                                                           usingBlock:^(CMTime time) {
                                                             [weakSelf emitStatus];
                                                           }];

  NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
  NSOperationQueue *main = NSOperationQueue.mainQueue;
  [self.notificationObservers addObject:[center addObserverForName:AVPlayerItemDidPlayToEndTimeNotification
                                                            object:nil
                                                             queue:main
                                                        usingBlock:^(NSNotification *note) {
                                                          [weakSelf itemEnded:note.object];
                                                        }]];
  [self.notificationObservers addObject:[center addObserverForName:AVPlayerItemFailedToPlayToEndTimeNotification
                                                            object:nil
                                                             queue:main
                                                        usingBlock:^(NSNotification *note) {
                                                          NSError *error = note.userInfo[AVPlayerItemFailedToPlayToEndTimeErrorKey];
                                                          [weakSelf item:note.object failed:error];
                                                        }]];
  [self.notificationObservers addObject:[center addObserverForName:AVAudioSessionInterruptionNotification
                                                            object:nil
                                                             queue:main
                                                        usingBlock:^(NSNotification *note) {
                                                          [weakSelf handleInterruption:note];
                                                        }]];
  [self.notificationObservers addObject:[center addObserverForName:AVAudioSessionRouteChangeNotification
                                                            object:nil
                                                             queue:main
                                                        usingBlock:^(NSNotification *note) {
                                                          [weakSelf handleRouteChange:note];
                                                        }]];

  [self setUpRemoteCommands];
}

- (void)invalidate
{
  dispatch_async(dispatch_get_main_queue(), ^{
    [self tearDown];
  });
}

- (void)tearDown
{
  if (!self.player) return;
  MPRemoteCommandCenter *commands = MPRemoteCommandCenter.sharedCommandCenter;
  for (MPRemoteCommand *command in @[
         commands.playCommand, commands.pauseCommand, commands.togglePlayPauseCommand, commands.skipBackwardCommand,
         commands.skipForwardCommand, commands.changePlaybackPositionCommand, commands.changePlaybackRateCommand
       ]) {
    [command removeTarget:nil];
  }
  for (id observer in self.notificationObservers) [NSNotificationCenter.defaultCenter removeObserver:observer];
  [self.notificationObservers removeAllObjects];
  if (self.timeObserver) [self.player removeTimeObserver:self.timeObserver];
  self.timeObserver = nil;
  [self.player removeObserver:self forKeyPath:@"timeControlStatus" context:kTimeControlContext];
  [self replaceItem:nil];
  self.player = nil;
  MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo = nil;
}

#pragma mark - Spec

- (void)load:(NSString *)url
         title:(NSString *)title
        artist:(NSString *)artist
    artworkUrl:(NSString *_Nullable)artworkUrl
       startAt:(double)startAt
          rate:(double)rate
         token:(double)token
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSURL *media = [NSURL URLWithString:url];
    self.loadToken = (NSUInteger)token;
    self.title = title;
    self.artist = artist;
    self.artwork = nil;
    self.speed = rate > 0 ? (float)rate : 1;
    self.ended = NO;
    self.wantsPlay = NO;
    self.starting = NO;
    self.error = IsWebURL(media) ? nil : @"invalid_url";
    self.pendingSeek = MAX(0, startAt);
    self.seeking = NO;
    self.seekToken += 1;
    [self.player pause];
    [self replaceItem:IsWebURL(media) ? [AVPlayerItem playerItemWithURL:media] : nil];
    [self loadArtwork:artworkUrl token:self.loadToken];
    [self updateNowPlaying];
    [self emitStatus];
  });
}

- (void)play
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!self.player.currentItem) return;
    [self activateSession];
    if (self.ended) {
      self.ended = NO;
      [self.player seekToTime:kCMTimeZero];
    }
    self.wantsPlay = YES;
    self.starting = YES;
    if (self.player.currentItem.status == AVPlayerItemStatusReadyToPlay && !self.seeking) [self startIfWaiting];
    [self updateNowPlaying];
    [self emitStatus];
  });
}

- (void)pause
{
  dispatch_async(dispatch_get_main_queue(), ^{
    self.wantsPlay = NO;
    self.starting = NO;
    [self.player pause];
    [self updateNowPlaying];
    [self emitStatus];
  });
}

- (void)seekTo:(double)seconds
{
  dispatch_async(dispatch_get_main_queue(), ^{
    [self seekToSeconds:seconds];
  });
}

- (void)setRate:(double)rate
{
  dispatch_async(dispatch_get_main_queue(), ^{
    [self applyRate:rate];
  });
}

- (void)stop
{
  dispatch_async(dispatch_get_main_queue(), ^{
    self.wantsPlay = NO;
    self.starting = NO;
    self.seeking = NO;
    self.seekToken += 1;
    self.pendingSeek = 0;
    // JS tokens start at 1, so nothing after a stop matches a load.
    self.loadToken = 0;
    [self.player pause];
    [self replaceItem:nil];
    MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo = nil;
    if (self.sessionActive) {
      [AVAudioSession.sharedInstance setActive:NO
                                   withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation
                                         error:nil];
      self.sessionActive = NO;
    }
    [self emitStatus];
  });
}

#pragma mark - Player

- (void)replaceItem:(AVPlayerItem *_Nullable)item
{
  AVPlayerItem *old = self.player.currentItem;
  if (old) [old removeObserver:self forKeyPath:@"status" context:kItemStatusContext];
  if (item) [item addObserver:self forKeyPath:@"status" options:0 context:kItemStatusContext];
  [self.player replaceCurrentItemWithPlayerItem:item];
}

- (void)seekToSeconds:(double)seconds
{
  AVPlayerItem *item = self.player.currentItem;
  if (!item) return;
  double duration = FiniteSeconds(item.duration);
  double target = MAX(0, duration > 0 ? MIN(seconds, duration) : seconds);
  self.pendingSeek = target;
  // Not ready yet: the ready handler seeks there.
  if (item.status != AVPlayerItemStatusReadyToPlay) return;
  self.ended = NO;
  self.seeking = YES;
  self.seekToken += 1;
  NSUInteger token = self.seekToken;
  CMTime tolerance = CMTimeMakeWithSeconds(kSeekToleranceSeconds, NSEC_PER_SEC);
  __weak RCTNativeAudio *weakSelf = self;
  [self.player seekToTime:CMTimeMakeWithSeconds(target, NSEC_PER_SEC)
          toleranceBefore:tolerance
           toleranceAfter:tolerance
        completionHandler:^(BOOL finished) {
          dispatch_async(dispatch_get_main_queue(), ^{
            RCTNativeAudio *strongSelf = weakSelf;
            // A newer seek, load, or stop replaced this one; its own completion reports.
            if (!strongSelf || strongSelf.seekToken != token) return;
            strongSelf.seeking = NO;
            strongSelf.pendingSeek = 0;
            [strongSelf startIfWaiting];
            [strongSelf updateNowPlaying];
            [strongSelf emitStatus];
          });
        }];
}

// Applies the rate that play held back. Setting rate (rather than playImmediatelyAtRate:) keeps AVPlayer's
// stall protection for streams.
- (void)startIfWaiting
{
  if (!self.starting) return;
  self.starting = NO;
  self.player.rate = self.speed;
}

// The item's position, or where it's headed until it's ready and the latest seek has landed. Reporting
// AVPlayer's currentTime then would read about 0, and JS would save that as the resume point.
- (double)position
{
  AVPlayerItem *item = self.player.currentItem;
  if (!item) return 0;
  return self.seeking || item.status != AVPlayerItemStatusReadyToPlay ? self.pendingSeek : FiniteSeconds(self.player.currentTime);
}

- (void)applyRate:(double)rate
{
  if (rate <= 0) return;
  self.speed = (float)rate;
  if (self.player.timeControlStatus != AVPlayerTimeControlStatusPaused) self.player.rate = self.speed;
  [self updateNowPlaying];
  [self emitStatus];
}

- (BOOL)isPlaying
{
  return self.starting || self.player.timeControlStatus != AVPlayerTimeControlStatusPaused;
}

- (void)itemEnded:(AVPlayerItem *)item
{
  if (item != self.player.currentItem) return;
  self.ended = YES;
  self.wantsPlay = NO;
  [self updateNowPlaying];
  [self emitStatus];
}

- (void)item:(AVPlayerItem *)item failed:(NSError *_Nullable)error
{
  if (item != self.player.currentItem) return;
  self.wantsPlay = NO;
  self.starting = NO;
  self.error = error.localizedDescription ?: @"playback_failed";
  [self.player pause];
  [self updateNowPlaying];
  [self emitStatus];
}

- (void)observeValueForKeyPath:(NSString *)keyPath
                      ofObject:(id)object
                        change:(NSDictionary<NSKeyValueChangeKey, id> *)change
                       context:(void *)context
{
  if (context == kTimeControlContext) {
    dispatch_async(dispatch_get_main_queue(), ^{
      [self updateNowPlaying];
      [self emitStatus];
    });
  } else if (context == kItemStatusContext) {
    dispatch_async(dispatch_get_main_queue(), ^{
      AVPlayerItem *item = object;
      if (item != self.player.currentItem) return;
      if (item.status == AVPlayerItemStatusFailed) {
        [self item:item failed:item.error];
      } else if (item.status == AVPlayerItemStatusReadyToPlay) {
        // Seek to the resume point before any audio plays; the seek's completion starts a waiting play.
        if (self.pendingSeek > 0) [self seekToSeconds:self.pendingSeek];
        else [self startIfWaiting];
        [self updateNowPlaying];
        [self emitStatus];
      }
    });
  } else {
    [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
  }
}

- (void)emitStatus
{
  if (!_eventEmitterCallback) return;
  AVPlayerItem *item = self.player.currentItem;
  BOOL waiting = self.starting || self.player.timeControlStatus == AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate;
  [self emitOnStatus:@{
    @"position" : @([self position]),
    @"duration" : @(item ? FiniteSeconds(item.duration) : 0),
    @"playing" : @(item != nil && !self.error && [self isPlaying]),
    @"buffering" : @(item != nil && !self.error && waiting),
    @"ended" : @(self.ended),
    @"rate" : @(self.speed),
    @"error" : self.error ?: (id)[NSNull null],
    @"token" : @(self.loadToken),
  }];
}

#pragma mark - Audio session

- (void)activateSession
{
  if (self.sessionActive) return;
  AVAudioSession *session = AVAudioSession.sharedInstance;
  // Spoken-audio mode makes navigation prompts pause the episode instead of talking over it.
  [session setCategory:AVAudioSessionCategoryPlayback mode:AVAudioSessionModeSpokenAudio options:0 error:nil];
  self.sessionActive = [session setActive:YES error:nil];
}

- (void)handleInterruption:(NSNotification *)note
{
  NSUInteger type = [note.userInfo[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue];
  if (type == AVAudioSessionInterruptionTypeBegan) {
    // AVPlayer has already paused; tell JS. wantsPlay stays set so we know to resume.
    self.sessionActive = NO;
    self.starting = NO;
    [self updateNowPlaying];
    [self emitStatus];
  } else {
    NSUInteger options = [note.userInfo[AVAudioSessionInterruptionOptionKey] unsignedIntegerValue];
    if ((options & AVAudioSessionInterruptionOptionShouldResume) && self.wantsPlay) [self play];
  }
}

- (void)handleRouteChange:(NSNotification *)note
{
  NSUInteger reason = [note.userInfo[AVAudioSessionRouteChangeReasonKey] unsignedIntegerValue];
  if (reason == AVAudioSessionRouteChangeReasonOldDeviceUnavailable) [self pause];
}

#pragma mark - Now Playing and remote commands

- (void)loadArtwork:(NSString *_Nullable)artworkUrl token:(NSUInteger)token
{
  NSURL *url = artworkUrl ? [NSURL URLWithString:artworkUrl] : nil;
  if (!IsWebURL(url)) return;
  __weak RCTNativeAudio *weakSelf = self;
  [[NSURLSession.sharedSession dataTaskWithURL:url
                             completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
                               UIImage *image = data ? [UIImage imageWithData:data] : nil;
                               if (!image) return;
                               dispatch_async(dispatch_get_main_queue(), ^{
                                 RCTNativeAudio *strongSelf = weakSelf;
                                 // A different episode loaded meanwhile: drop this artwork.
                                 if (!strongSelf || strongSelf.loadToken != token) return;
                                 strongSelf.artwork = [[MPMediaItemArtwork alloc]
                                     initWithBoundsSize:image.size
                                         requestHandler:^UIImage *(CGSize size) {
                                           return image;
                                         }];
                                 [strongSelf updateNowPlaying];
                               });
                             }] resume];
}

// Called on load, play/pause, seek, and rate change. iOS extrapolates elapsed time from the rate.
- (void)updateNowPlaying
{
  AVPlayerItem *item = self.player.currentItem;
  if (!item) {
    MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo = nil;
    return;
  }
  NSMutableDictionary *info = [NSMutableDictionary dictionary];
  info[MPMediaItemPropertyTitle] = self.title;
  info[MPMediaItemPropertyArtist] = self.artist;
  info[MPNowPlayingInfoPropertyMediaType] = @(MPNowPlayingInfoMediaTypeAudio);
  double duration = FiniteSeconds(item.duration);
  if (duration > 0) info[MPMediaItemPropertyPlaybackDuration] = @(duration);
  info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = @([self position]);
  info[MPNowPlayingInfoPropertyPlaybackRate] = @([self isPlaying] ? self.speed : 0);
  info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = @(self.speed);
  if (self.artwork) info[MPMediaItemPropertyArtwork] = self.artwork;
  MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo = info;
}

// Registered once per module instance; tearDown removes the targets so they never double-fire.
- (void)setUpRemoteCommands
{
  MPRemoteCommandCenter *center = MPRemoteCommandCenter.sharedCommandCenter;
  __weak RCTNativeAudio *weakSelf = self;
  MPRemoteCommandHandlerStatus (^ready)(void) = ^{
    return weakSelf.player.currentItem ? MPRemoteCommandHandlerStatusSuccess
                                       : MPRemoteCommandHandlerStatusNoActionableNowPlayingItem;
  };

  [center.playCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
    [weakSelf play];
    return ready();
  }];
  [center.pauseCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
    [weakSelf pause];
    return ready();
  }];
  [center.togglePlayPauseCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
    if ([weakSelf isPlaying]) [weakSelf pause];
    else [weakSelf play];
    return ready();
  }];

  center.skipBackwardCommand.preferredIntervals = @[ @(kSkipBackwardSeconds) ];
  [center.skipBackwardCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
    double interval = ((MPSkipIntervalCommandEvent *)event).interval ?: kSkipBackwardSeconds;
    [weakSelf seekToSeconds:[weakSelf position] - interval];
    return ready();
  }];
  center.skipForwardCommand.preferredIntervals = @[ @(kSkipForwardSeconds) ];
  [center.skipForwardCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
    double interval = ((MPSkipIntervalCommandEvent *)event).interval ?: kSkipForwardSeconds;
    [weakSelf seekToSeconds:[weakSelf position] + interval];
    return ready();
  }];

  [center.changePlaybackPositionCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
    [weakSelf seekToSeconds:((MPChangePlaybackPositionCommandEvent *)event).positionTime];
    return ready();
  }];

  center.changePlaybackRateCommand.supportedPlaybackRates = @[ @0.75, @1, @1.25, @1.5, @1.75, @2 ];
  [center.changePlaybackRateCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
    [weakSelf applyRate:((MPChangePlaybackRateCommandEvent *)event).playbackRate];
    return ready();
  }];

  center.nextTrackCommand.enabled = NO;
  center.previousTrackCommand.enabled = NO;
}

@end
