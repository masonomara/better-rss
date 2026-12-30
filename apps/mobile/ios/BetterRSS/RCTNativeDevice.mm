#import "RCTNativeDevice.h"
#import <PhotosUI/PhotosUI.h>
#import <React/RCTUtils.h>
#import <SafariServices/SafariServices.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static const NSInteger kMaxTextBytes = 5 * 1024 * 1024;
static const CGFloat kAvatarSize = 256.0;
static const CGFloat kAvatarJpegQuality = 0.75;
static const NSUInteger kMaxAvatarDataUriLength = 100000;

@interface RCTNativeDevice () <UIDocumentPickerDelegate, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate>
@property (nonatomic, copy, nullable) RCTPromiseResolveBlock pickResolve;
@property (nonatomic, copy, nullable) RCTPromiseResolveBlock avatarResolve;
@end

@implementation RCTNativeDevice

RCT_EXPORT_MODULE(NativeDevice)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeDeviceSpecJSI>(params);
}

- (void)openSafari:(NSString *)url readerMode:(BOOL)readerMode
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSURL *target = [NSURL URLWithString:url];
    NSString *scheme = target.scheme.lowercaseString;
    if (!target || (![scheme isEqualToString:@"http"] && ![scheme isEqualToString:@"https"])) return;
    SFSafariViewControllerConfiguration *config = [SFSafariViewControllerConfiguration new];
    config.entersReaderIfAvailable = readerMode;
    SFSafariViewController *safari = [[SFSafariViewController alloc] initWithURL:target configuration:config];
    [RCTPresentedViewController() presentViewController:safari animated:YES completion:nil];
  });
}

- (void)impact
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIImpactFeedbackGenerator *generator = [[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleLight];
    [generator impactOccurred];
  });
}

- (void)copy:(NSString *)text
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIPasteboard.generalPasteboard.string = text;
  });
}

+ (nullable NSString *)textAtURL:(NSURL *)url
{
  BOOL scoped = [url startAccessingSecurityScopedResource];
  NSString *text = nil;
  NSNumber *size = nil;
  if ([url getResourceValue:&size forKey:NSURLFileSizeKey error:nil] && size != nil && size.unsignedLongLongValue <= (unsigned long long)kMaxTextBytes) {
    text = [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:nil];
  }
  if (scoped) [url stopAccessingSecurityScopedResource];
  return text;
}

- (void)pickText:(NSArray *)extensions resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIViewController *presenter = RCTPresentedViewController();
    if (!presenter) {
      resolve([NSNull null]);
      return;
    }
    if (self.pickResolve) {
      self.pickResolve([NSNull null]);
      self.pickResolve = nil;
    }
    NSMutableArray<UTType *> *types = [NSMutableArray arrayWithObject:UTTypeXML];
    for (NSString *extension in extensions) {
      UTType *type = [UTType typeWithFilenameExtension:extension];
      if (type) [types addObject:type];
    }
    UIDocumentPickerViewController *picker = [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:types asCopy:YES];
    picker.delegate = self;
    self.pickResolve = resolve;
    [presenter presentViewController:picker animated:YES completion:nil];
  });
}

- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls
{
  NSURL *url = urls.firstObject;
  NSString *text = url ? [RCTNativeDevice textAtURL:url] : nil;
  if (self.pickResolve) self.pickResolve(text ?: [NSNull null]);
  self.pickResolve = nil;
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller
{
  if (self.pickResolve) self.pickResolve([NSNull null]);
  self.pickResolve = nil;
}

+ (nullable NSString *)encodeAvatarImage:(UIImage *)image
{
  CGSize src = image.size;
  if (src.width <= 0 || src.height <= 0) return nil;
  CGFloat scale = MAX(kAvatarSize / src.width, kAvatarSize / src.height);
  CGSize scaled = CGSizeMake(src.width * scale, src.height * scale);
  CGRect drawRect = CGRectMake((kAvatarSize - scaled.width) * 0.5, (kAvatarSize - scaled.height) * 0.5, scaled.width, scaled.height);

  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat preferredFormat];
  format.scale = 1.0;
  format.opaque = YES;
  UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(kAvatarSize, kAvatarSize) format:format];
  UIImage *resized = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
    [[UIColor whiteColor] setFill];
    [context fillRect:CGRectMake(0, 0, kAvatarSize, kAvatarSize)];
    [image drawInRect:drawRect];
  }];
  NSData *jpeg = UIImageJPEGRepresentation(resized, kAvatarJpegQuality);
  if (!jpeg) return nil;
  NSString *uri = [NSString stringWithFormat:@"data:image/jpeg;base64,%@", [jpeg base64EncodedStringWithOptions:0]];
  return uri.length <= kMaxAvatarDataUriLength ? uri : nil;
}

- (void)pickAvatar:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self.avatarResolve) {
      self.avatarResolve([NSNull null]);
      self.avatarResolve = nil;
    }
    UIViewController *presenter = RCTPresentedViewController();
    if (!presenter) {
      resolve([NSNull null]);
      return;
    }
    PHPickerConfiguration *config = [[PHPickerConfiguration alloc] init];
    config.filter = [PHPickerFilter imagesFilter];
    config.selectionLimit = 1;
    PHPickerViewController *picker = [[PHPickerViewController alloc] initWithConfiguration:config];
    picker.delegate = self;
    picker.presentationController.delegate = self;
    self.avatarResolve = resolve;
    [presenter presentViewController:picker animated:YES completion:nil];
  });
}

- (void)presentationControllerDidDismiss:(UIPresentationController *)presentationController
{
  if ([presentationController.presentedViewController isKindOfClass:[PHPickerViewController class]] && self.avatarResolve) {
    RCTPromiseResolveBlock resolve = self.avatarResolve;
    self.avatarResolve = nil;
    resolve([NSNull null]);
  }
}

- (void)picker:(PHPickerViewController *)picker didFinishPicking:(NSArray<PHPickerResult *> *)results
{
  RCTPromiseResolveBlock resolve = self.avatarResolve;
  self.avatarResolve = nil;
  [picker dismissViewControllerAnimated:YES completion:nil];
  if (!resolve) return;
  NSItemProvider *provider = results.firstObject.itemProvider;
  if (!provider || ![provider canLoadObjectOfClass:[UIImage class]]) {
    resolve([NSNull null]);
    return;
  }
  [provider loadObjectOfClass:[UIImage class] completionHandler:^(__kindof id<NSItemProviderReading> object, NSError *error) {
    UIImage *image = [object isKindOfClass:[UIImage class]] ? (UIImage *)object : nil;
    NSString *uri = image ? [RCTNativeDevice encodeAvatarImage:image] : nil;
    resolve(uri ?: [NSNull null]);
  }];
}

- (void)readText:(NSString *)url resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  NSURL *target = [NSURL URLWithString:url];
  NSString *text = target.isFileURL ? [RCTNativeDevice textAtURL:target] : nil;
  resolve(text ?: [NSNull null]);
}

- (void)shareFile:(NSString *)name text:(NSString *)text resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  NSString *safeName = name.lastPathComponent;
  if (safeName.length == 0 || [safeName isEqualToString:@"."] || [safeName isEqualToString:@".."]) {
    resolve(@NO);
    return;
  }
  NSURL *dir = [NSFileManager.defaultManager.temporaryDirectory URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
  if (![NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil]) {
    resolve(@NO);
    return;
  }
  NSURL *file = [dir URLByAppendingPathComponent:safeName];
  if (![text writeToURL:file atomically:YES encoding:NSUTF8StringEncoding error:nil]) {
    [NSFileManager.defaultManager removeItemAtURL:dir error:nil];
    resolve(@NO);
    return;
  }
  dispatch_async(dispatch_get_main_queue(), ^{
    UIViewController *presenter = RCTPresentedViewController();
    if (!presenter) {
      [NSFileManager.defaultManager removeItemAtURL:dir error:nil];
      resolve(@NO);
      return;
    }
    UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:@[ file ] applicationActivities:nil];
    sheet.popoverPresentationController.sourceView = presenter.view;
    sheet.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(presenter.view.bounds), CGRectGetMidY(presenter.view.bounds), 1, 1);
    sheet.popoverPresentationController.permittedArrowDirections = 0;
    sheet.completionWithItemsHandler = ^(UIActivityType type, BOOL completed, NSArray *items, NSError *error) {
      [NSFileManager.defaultManager removeItemAtURL:dir error:nil];
      resolve(@(completed));
    };
    [presenter presentViewController:sheet animated:YES completion:nil];
  });
}

@end
