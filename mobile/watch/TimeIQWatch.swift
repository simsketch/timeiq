import SwiftUI

@main
struct TimeIQWatch: App {
  @ObservedObject private var phone = PhoneLink.shared
  @Environment(\.scenePhase) private var phase

  init() { PhoneLink.shared.start() }

  var body: some Scene {
    WindowGroup { Today(agenda: phone.agenda) }
      .onChange(of: phase, initial: true) { if phase == .active { PhoneLink.shared.ask() } }
      .backgroundTask(.watchConnectivity) { await PhoneLink.shared.finishReceiving() }
  }
}

/// The Block week palette from lib/theme.ts, dark as every watch app is. Tangerine is only for free time.
extension Color {
  static let tray = Color(red: 0x2a / 255, green: 0x2c / 255, blue: 0x31 / 255)
  static let trayEdge = Color(red: 0x3a / 255, green: 0x3d / 255, blue: 0x44 / 255)
  static let busy = Color(red: 0x94 / 255, green: 0xa3 / 255, blue: 0xb8 / 255)
  static let brand = Color(red: 0xf2 / 255, green: 0x69 / 255, blue: 0x0d / 255)
  static let brandEdge = Color(red: 0xc8 / 255, green: 0x50 / 255, blue: 0x0a / 255)
  static let brandInk = Color(red: 0x11 / 255, green: 0x13 / 255, blue: 0x18 / 255)
}

extension Font {
  static func display(_ size: CGFloat, _ style: TextStyle) -> Font { .custom("BricolageGrotesque-Bold", size: size, relativeTo: style) }
}

struct Today: View {
  let agenda: Agenda?
  @State private var path: [Agenda.Item] = []

  var body: some View {
    NavigationStack(path: $path) {
      TimelineView(.everyMinute) { context in
        if let agenda, !agenda.isStale(at: context.date) {
          Day(agenda: agenda, now: context.date)
        } else {
          Message(old: agenda)
        }
      }
      .navigationDestination(for: Agenda.Item.self) { item in
        TimelineView(.everyMinute) { context in
          if let agenda, !agenda.isStale(at: context.date) {
            Details(agenda: agenda, item: item, now: context.date)
          } else {
            Message(old: agenda)
          }
        }
      }
    }
    // Signed out, moved or cancelled on the phone: an open event that is no longer there closes.
    .onChange(of: agenda?.items) { _, items in path.removeAll { items?.contains($0) != true } }
  }
}

struct Message: View {
  /// The agenda that went out of date, or nil when there is none.
  let old: Agenda?

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        Text(old == nil ? "No agenda yet" : "Out of date").font(.display(22, .title3))
        Text(old.map { "Last updated \($0.date($0.savedAt)), \($0.time($0.savedAt)). Open TimeIQ on your iPhone to refresh." }
          ?? "Open TimeIQ on your iPhone and sign in. Your agenda and free time follow.")
          .font(.body)
          .foregroundStyle(.secondary)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 4)
    }
    .navigationTitle("TimeIQ")
  }
}

struct Day: View {
  let agenda: Agenda
  let now: Date

  var body: some View {
    let items = agenda.today(at: now)
    let next = agenda.next(at: now)
    // What is on and what comes next lead, with their countdowns; then free time, then the rest.
    let leads = { (item: Agenda.Item) in !item.allDay && (item.start <= now || item == next) }
    List {
      Section {
        rows(items.filter(leads), countdown: true)
        if items.isEmpty { Text("Nothing else today").foregroundStyle(.secondary).listRowBackground(Color.clear) }
        FreeBlock(agenda: agenda, now: now)
        rows(items.filter { !leads($0) }, countdown: false)
      } header: {
        // Only when the account's clock differs from the watch's.
        if let zone = agenda.zoneNote(at: now) { Text("\(zone) time").textCase(nil) }
      } footer: {
        if next.map({ agenda.dayName($0.start, at: now) == nil }) ?? true { asOf }
      }
      if let next, let day = agenda.dayName(next.start, at: now) {
        Section { rows([next], countdown: true) } header: { Text(day).textCase(nil) } footer: { asOf }
      }
    }
    .navigationTitle(agenda.day(now))
  }

  private var asOf: some View { Text(agenda.asOf(now)) }

  private func rows(_ items: [Agenda.Item], countdown: Bool) -> some View {
    // By position: two calendars can hold the very same event.
    ForEach(Array(items.enumerated()), id: \.offset) { _, item in
      NavigationLink(value: item) { Row(agenda: agenda, item: item, now: now, countdown: countdown) }
    }
  }
}

struct Row: View {
  let agenda: Agenda
  let item: Agenda.Item
  let now: Date
  let countdown: Bool
  @Environment(\.dynamicTypeSize) private var textSize

  var body: some View {
    HStack(spacing: 8) {
      Capsule().fill(item.booking == nil ? Color.busy : .white).frame(width: 3)
      VStack(alignment: .leading, spacing: 1) {
        if countdown {
          Text(agenda.countdown(item, at: now))
            .font(.display(20, .title3))
            .lineLimit(textSize.isAccessibilitySize ? nil : 1)
            .minimumScaleFactor(0.65)
        }
        Text(item.title).font(.body.weight(.semibold)).lineLimit(2).privacySensitive()
        Text(item.allDay ? "All day" : agenda.range(item.start, item.end)).font(.footnote).foregroundStyle(.secondary)
      }
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }
}

struct FreeBlock: View {
  let agenda: Agenda
  let now: Date

  var body: some View {
    let words = agenda.freeBlock(at: now)
    let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
    VStack(alignment: .leading, spacing: 0) {
      Text(words.label).font(.footnote.weight(.semibold))
      Text(words.value).font(.display(19, .title3)).minimumScaleFactor(0.7)
    }
    .foregroundStyle(words.slot == nil ? Color.white : .brandInk)
    .padding(.vertical, 8)
    .frame(maxWidth: .infinity, alignment: .leading)
    .listRowBackground(ZStack {
      shape.fill(words.slot == nil ? Color.trayEdge : .brandEdge)
      shape.fill(words.slot == nil ? Color.tray : .brand).padding(.bottom, 3)
    })
    .accessibilityElement(children: .combine)
  }
}

struct Details: View {
  let agenda: Agenda
  let item: Agenda.Item
  let now: Date

  var body: some View {
    // Handoff throws on any other scheme.
    let link = item.link.flatMap { URL(string: $0) }.flatMap { ["http", "https"].contains($0.scheme) ? $0 : nil }
    ScrollView {
      VStack(alignment: .leading, spacing: 10) {
        VStack(alignment: .leading, spacing: 2) {
          Text(item.title).font(.display(22, .title3)).privacySensitive().accessibilityAddTraits(.isHeader)
          Text(agenda.date(item.start)).padding(.top, 4)
          Text(item.allDay ? "All day" : agenda.range(item.start, item.end))
          if let zone = agenda.zoneNote(at: now) { Text("\(zone) time").foregroundStyle(.secondary) }
          if !item.allDay, item.end > now { Text(agenda.countdown(item, at: now)).foregroundStyle(.secondary) }
        }
        if item.booking != nil {
          Label(item.detail.map { "Guest, \($0)" } ?? "Guest", systemImage: "person").privacySensitive()
        } else if let calendar = item.detail {
          Label(calendar, systemImage: "calendar")
        }
        if let place = item.place { Label(place, systemImage: "mappin").privacySensitive() }
        if let host = link?.host() {
          Label("Call on \(host)", systemImage: "video")
          Text("To join, open the App Switcher on your iPhone and tap the link at the bottom.")
            .font(.footnote)
            .foregroundStyle(.secondary)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 4)
    }
    .navigationTitle(item.booking == nil ? "Event" : "Booking")
    // Handoff: the call opens on the phone, since the watch can't join one.
    .userActivity(NSUserActivityTypeBrowsingWeb, isActive: link != nil) { $0.webpageURL = link }
  }
}
