import { NativeModule, requireOptionalNativeModule } from "expo";

export type DeviceEvent = {
  uid: string | null;
  title: string | null;
  start: number;
  end: number;
  allDay: boolean;
  /** The event's link, place and notes. They stay on the phone; only a video call link found in them is sent. */
  texts: string[];
};

declare class DeviceCalendarModule extends NativeModule<{ onChange: () => void }> {
  confirmAccess(): Promise<void>;
  refreshSources(): Promise<void>;
  canUpdateInBackground(): Promise<boolean>;
  listEvents(calendarIds: string[], start: number, end: number): Promise<DeviceEvent[]>;
}

/** Null on Android and the web. */
export default requireOptionalNativeModule<DeviceCalendarModule>("DeviceCalendar");
