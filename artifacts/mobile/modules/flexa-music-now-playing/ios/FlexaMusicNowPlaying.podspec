Pod::Spec.new do |s|
  s.name           = 'FlexaMusicNowPlaying'
  s.version        = '1.0.0'
  s.summary        = 'Flexa Music Now Playing / MediaSession bridge'
  s.description    = 'MPNowPlayingInfoCenter + MPRemoteCommandCenter for Flexa Music'
  s.license        = 'UNLICENSED'
  s.author         = 'Flexa Market'
  s.homepage       = 'https://flexamarket.com'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,mm,swift}'
  s.frameworks = 'MediaPlayer', 'UIKit'
end
