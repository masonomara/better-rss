#import "RCTNativeSafari.h"
#import <React/RCTUtils.h>
#import <SafariServices/SafariServices.h>

@implementation RCTNativeSafari

RCT_EXPORT_MODULE(NativeSafari)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeSafariSpecJSI>(params);
}

- (void)open:(NSString *)url readerMode:(BOOL)readerMode
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSURL *target = [NSURL URLWithString:url];
    if (!target) return;
    SFSafariViewControllerConfiguration *config = [SFSafariViewControllerConfiguration new];
    config.entersReaderIfAvailable = readerMode;
    SFSafariViewController *safari = [[SFSafariViewController alloc] initWithURL:target configuration:config];
    [RCTPresentedViewController() presentViewController:safari animated:YES completion:nil];
  });
}

@end
