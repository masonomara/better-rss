#import "RCTNativeDevice.h"
#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static const NSInteger kMaxTextBytes = 5 * 1024 * 1024;

@interface RCTNativeDevice () <UIDocumentPickerDelegate>
@property (nonatomic, copy, nullable) RCTPromiseResolveBlock pickResolve;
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
  NSNumber *size = nil;
  [url getResourceValue:&size forKey:NSURLFileSizeKey error:nil];
  if (size != nil && size.integerValue > kMaxTextBytes) return nil;
  BOOL scoped = [url startAccessingSecurityScopedResource];
  NSString *text = [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:nil];
  if (scoped) [url stopAccessingSecurityScopedResource];
  return text;
}

- (void)pickText:(NSArray *)extensions resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSMutableArray<UTType *> *types = [NSMutableArray arrayWithObject:UTTypeXML];
    for (NSString *extension in extensions) {
      UTType *type = [UTType typeWithFilenameExtension:extension];
      if (type) [types addObject:type];
    }
    UIDocumentPickerViewController *picker = [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:types asCopy:YES];
    picker.delegate = self;
    self.pickResolve = resolve;
    [RCTPresentedViewController() presentViewController:picker animated:YES completion:nil];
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

- (void)readText:(NSString *)url resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  NSURL *target = [NSURL URLWithString:url];
  NSString *text = target.isFileURL ? [RCTNativeDevice textAtURL:target] : nil;
  resolve(text ?: [NSNull null]);
}

- (void)shareFile:(NSString *)name text:(NSString *)text resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  NSURL *file = [NSFileManager.defaultManager.temporaryDirectory URLByAppendingPathComponent:name];
  if (![text writeToURL:file atomically:YES encoding:NSUTF8StringEncoding error:nil]) {
    resolve(@NO);
    return;
  }
  dispatch_async(dispatch_get_main_queue(), ^{
    UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:@[ file ] applicationActivities:nil];
    sheet.completionWithItemsHandler = ^(UIActivityType type, BOOL completed, NSArray *items, NSError *error) {
      resolve(@(completed));
    };
    [RCTPresentedViewController() presentViewController:sheet animated:YES completion:nil];
  });
}

@end
