Pod::Spec.new do |s|
  s.name             = 'notification_manager_platform_interface'
  s.version          = '1.0.1'
  s.summary          = 'Native iOS engine for the Notification Manager Flutter SDK.'
  s.description      = <<-DESC
Local notifications, notification categories/actions, scheduled delivery,
badge management, tap/dismiss event bridging and audio notification playback
for NotificationManager. Remote push transport is provided by Firebase Messaging.
                       DESC
  s.homepage         = 'https://github.com/akashkumar7313/notification_manager'
  s.license          = { :type => 'MIT', :file => 'LICENSE' }
  s.author           = { 'Akash Kumar Prajapati' => 'https://www.linkedin.com/in/akash-kumar-prajapati/' }
  s.source           = { :path => '.' }
  s.source_files      = 'notification_manager_platform_interface/Sources/notification_manager_platform_interface/**/*.swift'
  s.resource_bundles  = { 'notification_manager_privacy' => ['Resources/PrivacyInfo.xcprivacy'] }
  s.ios.deployment_target = '15.0'
  s.dependency 'Flutter'
  s.swift_version = '5.9'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
