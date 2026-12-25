import SwiftUI
import WidgetKit

// This extension carries the "complete" data protection entitlement: iOS replaces its widgets with a redacted
// placeholder while the phone is locked, so event titles never show there. LockWidget.swift has no titles at all.

@main
struct HomeWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "TimeIQHome", provider: AgendaProvider()) { entry in
      HomeView(entry: entry)
        .containerBackground(Color.card, for: .widget)
        .widgetURL(entry.link)
    }
    .configurationDisplayName("Today")
    .description("Your agenda for today and your next free time.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

/// The Block week palette from lib/theme.ts. Tangerine is only for free time.
extension Color {
  static let card = Color(light: 0xffffff, dark: 0x18191d)
  static let ink = Color(light: 0x111318, dark: 0xf2f2f3)
  static let muted = Color(light: 0x62656b, dark: 0x9c9ea3)
  static let tray = Color(light: 0xeaecf0, dark: 0x2a2c31)
  static let trayEdge = Color(light: 0xd9dce3, dark: 0x3a3d44)
  static let busy = Color(light: 0x94a3b8, dark: 0x64748b)
  static let brand = Color(light: 0xf2690d, dark: 0xf2690d)
  static let brandEdge = Color(light: 0xc8500a, dark: 0xc8500a)
  static let brandInk = Color(light: 0x111318, dark: 0x111318)

  init(light: Int, dark: Int) {
    self.init(uiColor: UIColor { traits in
      let hex = traits.userInterfaceStyle == .dark ? dark : light
      return UIColor(red: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
    })
  }
}

extension Font {
  static func display(_ size: CGFloat, _ style: TextStyle) -> Font { .custom("BricolageGrotesque-Bold", size: size, relativeTo: style) }
}

struct HomeView: View {
  @Environment(\.widgetFamily) private var family
  let entry: AgendaEntry

  var body: some View {
    if let agenda = entry.current {
      if family == .systemSmall {
        VStack(alignment: .leading, spacing: 6) {
          DayTitle(agenda: agenda, now: entry.date).fixedSize(horizontal: false, vertical: true)
          Rows(agenda: agenda, now: entry.date, most: 2, footer: false)
          // At large text sizes the rows give way, not this.
          FreeBlock(agenda: agenda, now: entry.date).fixedSize(horizontal: false, vertical: true)
        }
      } else {
        HStack(alignment: .top, spacing: 14) {
          VStack(alignment: .leading, spacing: 6) {
            DayTitle(agenda: agenda, now: entry.date)
            Spacer(minLength: 0)
            FreeBlock(agenda: agenda, now: entry.date)
          }
          Rows(agenda: agenda, now: entry.date, most: 4, footer: true)
        }
      }
    } else if let old = entry.agenda {
      Message(title: "Out of date", detail: "Last updated \(old.date(old.savedAt)), \(old.time(old.savedAt)). Open TimeIQ to refresh.")
    } else {
      Message(title: "TimeIQ", detail: "Open the app to see your day here.")
    }
  }
}

struct Message: View {
  let title: String
  let detail: String

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(title).font(.display(20, .title3)).foregroundStyle(Color.ink).lineLimit(1).minimumScaleFactor(0.6)
      Text(detail).font(.footnote).foregroundStyle(Color.muted).minimumScaleFactor(0.6)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}

struct DayTitle: View {
  let agenda: Agenda
  let now: Date

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 5) {
      Text(agenda.day(now)).font(.display(20, .title3)).foregroundStyle(Color.ink)
      // Only when the account's clock differs from the phone's.
      if let zone = agenda.zoneNote(at: now) { Text(zone).font(.caption2.weight(.semibold)).foregroundStyle(Color.muted) }
    }
    .lineLimit(1)
    .minimumScaleFactor(0.6)
  }
}

/// As many of today's items as fit at this text size.
struct Rows: View {
  let agenda: Agenda
  let now: Date
  let most: Int
  let footer: Bool

  var body: some View {
    let items = agenda.today(at: now)
    ViewThatFits(in: .vertical) {
      ForEach((0...min(most, items.count)).reversed(), id: \.self) { count in list(items, count) }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func list(_ items: [Agenda.Item], _ count: Int) -> some View {
    let more = items.count - count
    let asOf = footer ? agenda.asOf(now) : nil
    // The small widget has room for either a row or the count.
    let left = items.isEmpty ? "Nothing else today" : count == 0 ? "\(more) left today" : more > 0 && footer ? "\(more) more" : nil
    return VStack(alignment: .leading, spacing: 6) {
      ForEach(items.prefix(count), id: \.self) { item in
        if let id = item.booking, let url = URL(string: "timeiq://booking/\(id)") {
          Link(destination: url) { Row(agenda: agenda, item: item) }
        } else {
          Row(agenda: agenda, item: item)
        }
      }
      if left != nil || asOf != nil {
        Text([left, asOf].compactMap { $0 }.joined(separator: " · ")).font(.caption2).foregroundStyle(Color.muted).lineLimit(2)
      }
    }
  }
}

struct Row: View {
  let agenda: Agenda
  let item: Agenda.Item

  var body: some View {
    HStack(spacing: 7) {
      Capsule().fill(item.booking == nil ? Color.busy : Color.ink).frame(width: 3)
      VStack(alignment: .leading, spacing: 0) {
        Text(item.title).font(.caption.weight(.semibold)).foregroundStyle(Color.ink).privacySensitive()
        Text(item.allDay ? "All day" : agenda.range(item.start, item.end)).font(.caption2).foregroundStyle(Color.muted).minimumScaleFactor(0.7)
      }
      .lineLimit(1)
    }
    .fixedSize(horizontal: false, vertical: true)
    .accessibilityElement(children: .combine)
  }
}

struct FreeBlock: View {
  @Environment(\.widgetRenderingMode) private var mode
  let agenda: Agenda
  let now: Date

  var body: some View {
    if let slot = agenda.nextFree(at: now) {
      let isNow = slot.start == now
      // "Free now" leaves the start out, and the New booking screen then picks the next half hour.
      let start = isNow ? "" : "?start=\(slot.start.formatted(.iso8601))"
      Link(destination: URL(string: "timeiq://new-booking\(start)")!) {
        block(
          isNow ? "Free now" : ["Free", agenda.dayName(slot.start, at: now)].compactMap { $0 }.joined(separator: " · "),
          isNow ? "Until \(agenda.time(slot.end))" : agenda.range(slot.start, slot.end),
          ink: .brandInk, fill: .brand, edge: .brandEdge
        )
        // The tint colour in tinted mode goes to free time, as tangerine does in full colour.
        .widgetAccentable()
      }
    } else if agenda.free == nil {
      block("Free time unknown", "Calendar not syncing", ink: .ink, fill: .tray, edge: .trayEdge)
    } else {
      block("No free time", "Through \(agenda.date(agenda.freeThrough.addingTimeInterval(-1)))", ink: .ink, fill: .tray, edge: .trayEdge)
    }
  }

  private func block(_ label: String, _ value: String, ink: Color, fill: Color, edge: Color) -> some View {
    let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
    // Tinted widgets keep only each colour's opacity, so a solid block would swallow its own text.
    let solid = mode == .fullColor
    return VStack(alignment: .leading, spacing: 0) {
      Text(label).font(.caption2.weight(.semibold))
      Text(value).font(.display(16, .callout))
    }
    .lineLimit(1)
    .minimumScaleFactor(0.45)
    .foregroundStyle(solid ? ink : .primary)
    .padding(.horizontal, 10)
    .padding(.vertical, 7)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background {
      if solid {
        shape.fill(edge)
        shape.fill(fill).padding(.bottom, 3)
      } else {
        shape.fill(.primary.opacity(0.12))
        shape.strokeBorder(.primary.opacity(0.7), lineWidth: 1.5)
      }
    }
    .accessibilityElement(children: .combine)
  }
}
