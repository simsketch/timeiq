Pod::Spec.new do |s|
  s.name           = 'WidgetSnapshot'
  s.version        = '1.0.0'
  s.summary        = 'Hands the TimeIQ widgets and Siri what they may show'
  s.homepage       = 'https://timeiq.app'
  s.license        = 'UNLICENSED'
  s.author         = 'TimeIQ'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
