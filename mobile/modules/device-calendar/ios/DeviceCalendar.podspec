Pod::Spec.new do |s|
  s.name           = 'DeviceCalendar'
  s.version        = '1.0.0'
  s.summary        = 'Reads iPhone calendar events with their invite ids'
  s.license        = 'UNLICENSED'
  s.author         = 'TimeIQ'
  s.homepage       = 'https://timeiq.app'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
