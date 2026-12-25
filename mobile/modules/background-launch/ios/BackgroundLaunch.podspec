Pod::Spec.new do |s|
  s.name           = 'BackgroundLaunch'
  s.version        = '1.0.0'
  s.summary        = 'Starts JavaScript when iOS opens the app in the background'
  s.license        = 'UNLICENSED'
  s.author         = 'TimeIQ'
  s.homepage       = 'https://timeiq.app'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'Expo'
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
