// Adds the Home Screen and Lock Screen widget extensions, the Apple Watch app with its complications, and the Siri
// shortcuts to the app itself, on every prebuild.
// The Swift lives in widgets/ and watch/ and is compiled from there, so nothing is copied into the generated ios/ folder.
// Two extensions because one entitlement covers a whole extension: Home.entitlements hides event titles on a locked
// phone, and the Lock Screen widgets have to stay readable there.
// Not expo-widgets: Siri needs the same free-time logic in Swift, and its JavaScript layouts can't see the text size.
const { withXcodeProject } = require("expo/config-plugins");

const FONT = "../node_modules/@expo-google-fonts/bricolage-grotesque/700Bold/BricolageGrotesque_700Bold.ttf";
const APP_SOURCES = ["Agenda.swift", "Shortcuts.swift"];
const PHONE = {
  IPHONEOS_DEPLOYMENT_TARGET: "17.0", // containerBackground; older phones get the app without widgets
  TARGETED_DEVICE_FAMILY: '"1,2"',
};
const WATCH = {
  SDKROOT: "watchos",
  SUPPORTED_PLATFORMS: '"watchos watchsimulator"',
  TARGETED_DEVICE_FAMILY: "4",
  WATCHOS_DEPLOYMENT_TARGET: "10.0", // containerBackground here too; watchOS 10 needs an iPhone on iOS 17
};
// The watch pair takes the library's old types, which embed the app in Watch/ and the complications in the watch app.
// `product` then makes them today's kinds: a watch app without a WatchKit extension, and a WidgetKit extension.
const TARGETS = [
  { name: "TimeIQWidgets", id: "widgets", type: "app_extension", sources: ["Agenda.swift", "Shared.swift", "HomeWidget.swift"], resources: [FONT], entitlements: "Home.entitlements", settings: PHONE },
  { name: "TimeIQLockWidgets", id: "lock-widgets", type: "app_extension", sources: ["Agenda.swift", "Shared.swift", "LockWidget.swift"], resources: [], entitlements: "Lock.entitlements", settings: PHONE },
  {
    name: "TimeIQWatch", id: "watchkitapp", type: "watch2_app", product: "com.apple.product-type.application",
    sources: [...APP_SOURCES, "../modules/widget-snapshot/ios/WatchMessage.swift", "../watch/PhoneLink.swift", "../watch/TimeIQWatch.swift"],
    resources: [FONT, "../watch/Assets.xcassets"], entitlements: "Lock.entitlements",
    settings: { ...WATCH, INFOPLIST_FILE: '"../watch/Info.plist"', ASSETCATALOG_COMPILER_APPICON_NAME: "AppIcon" },
  },
  {
    name: "TimeIQWatchWidgets", id: "watchkitapp.widgets", type: "watch2_extension", product: "com.apple.product-type.app-extension",
    sources: ["Agenda.swift", "Shared.swift", "LockWidget.swift"], resources: [], entitlements: "Lock.entitlements", settings: WATCH,
  },
];

module.exports = (config) =>
  withXcodeProject(config, (c) => {
    const project = c.modResults;
    if (project.pbxTargetByName(TARGETS[0].name)) return c; // prebuild without --clean
    const { objects } = project.hash.project;
    objects.PBXTargetDependency ??= {}; // addTarget skips the dependency when these are missing
    objects.PBXContainerItemProxy ??= {};

    const files = [...new Set([...APP_SOURCES, ...TARGETS.flatMap((e) => [...e.sources, ...e.resources])])];
    const group = project.addPbxGroup(files, "Widgets", "../widgets");
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    const refs = Object.fromEntries(files.map((f, i) => [f, group.pbxGroup.children[i].value]));
    // One build file per target: the library would share one between them.
    const compile = (phase, names) => {
      for (const name of names) {
        const uuid = project.generateUuid();
        const comment = name.split("/").pop();
        objects.PBXBuildFile[uuid] = { isa: "PBXBuildFile", fileRef: refs[name], fileRef_comment: comment };
        objects.PBXBuildFile[`${uuid}_comment`] = comment;
        phase.files.push({ value: uuid, comment });
      }
    };

    compile(project.pbxSourcesBuildPhaseObj(project.getFirstTarget().uuid), APP_SOURCES);

    const added = TARGETS.map((ext) => {
      const target = project.addTarget(ext.name, ext.type, ext.name, `${c.ios.bundleIdentifier}.${ext.id}`);
      compile(project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", target.uuid).buildPhase, ext.sources);
      compile(project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid).buildPhase, ext.resources);
      project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", target.uuid);
      const configurations = objects.XCConfigurationList[target.pbxNativeTarget.buildConfigurationList].buildConfigurations;
      for (const { value } of configurations) {
        Object.assign(objects.XCBuildConfiguration[value].buildSettings, {
          CODE_SIGN_ENTITLEMENTS: `"../widgets/${ext.entitlements}"`,
          CODE_SIGN_STYLE: "Automatic",
          CURRENT_PROJECT_VERSION: `"${c.ios.buildNumber ?? "1"}"`, // fastlane passes the app's own number to every target
          DEVELOPMENT_TEAM: c.ios.appleTeamId,
          GENERATE_INFOPLIST_FILE: "YES",
          INFOPLIST_FILE: '"../widgets/Info.plist"',
          INFOPLIST_KEY_CFBundleDisplayName: "TimeIQ",
          ...(ext.type === "watch2_app" && { INFOPLIST_KEY_WKCompanionAppBundleIdentifier: c.ios.bundleIdentifier }),
          MARKETING_VERSION: `"${c.version}"`,
          SWIFT_VERSION: "5.0",
          ...ext.settings,
        });
      }
      return target;
    });
    // Last: adding the complications looks the watch app up by its old type.
    added.forEach((target, i) => { if (TARGETS[i].product) target.pbxNativeTarget.productType = `"${TARGETS[i].product}"`; });
    return c;
  });
