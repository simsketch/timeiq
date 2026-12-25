"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CalendarPicker } from "@/components/booking/calendar-picker";
import { TimeSlots } from "@/components/booking/time-slots";
import { BookingForm, BookingFormData } from "@/components/booking/booking-form";
import { DoneHeading } from "@/components/booking/done-heading";
import { LoadFailed } from "@/components/booking/load-failed";
import { apiFetch, errorKind, isOutage } from "@/lib/api";
import { Calendar, Clock, CheckCircle2, ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ClockLoader } from "@/components/ui/clock-loader";
import { describeSlot, guestTimeZone, slotDates, timeZoneLabel } from "@/lib/booking-time";

interface BookingDetails {
  id: string;
  visitor_name: string;
  visitor_email: string;
  visitor_notes: string | null;
  visitor_phone: string | null;
  visitor_company: string | null;
  visitor_url: string | null;
  starts_at: string;
  ends_at: string;
  status: string;
  event_slug: string;
  username: string;
  host_name: string | null;
  event_type_name: string;
  duration_minutes: number;
  price_cents: number | null;
  refund_eligible: boolean;
}

interface EventType {
  id: number;
  name: string;
  slug: string;
  duration_minutes: number;
  description: string | null;
  location: string | null;
  color: string;
  buffer_minutes: number;
  host_name: string | null;
  collect_phone: boolean;
  require_phone: boolean;
  collect_company: boolean;
  require_company: boolean;
  collect_url: boolean;
  require_url: boolean;
}

interface AvailableSlot {
  start: string;
}

export default function ReschedulePage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const bookingId = params.bookingId as string;
  const token = searchParams.get("token");
  const t = useTranslations("manageBooking");
  const tb = useTranslations("booking");
  const tc = useTranslations("common");
  const locale = useLocale();

  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [eventType, setEventType] = useState<EventType | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(new Date());
  const [availableSlots, setAvailableSlots] = useState<AvailableSlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  // Without a token there is nothing to load; go straight to the invalid-link state.
  const [loading, setLoading] = useState(Boolean(token));
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [rescheduled, setRescheduled] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // The 24 hours before a paid booking can begin while this page is open.
  const [tooLate, setTooLate] = useState(false);
  const [slotsError, setSlotsError] = useState(false);
  // Numbers each slots request; only the newest may update the list.
  const [slotRequests] = useState(() => ({ latest: 0 }));

  useEffect(() => {
    if (token) fetchBookingDetails();
  }, [token]);

  useEffect(() => {
    if (selectedDate && booking) {
      fetchAvailableSlots(selectedDate);
    }
  }, [selectedDate, booking]);

  function selectDate(date: Date | undefined) {
    setSelectedDate(date);
    setSelectedSlot(null);
    setAvailableSlots([]);
  }

  async function fetchBookingDetails() {
    try {
      const data = await apiFetch<BookingDetails>(
        `/api/public/bookings/${bookingId}?token=${encodeURIComponent(token ?? "")}`
      );
      setBooking(data);

      // Which intake fields to show. An event type switched off since has none to offer; the booking can still move.
      if (data.username && data.event_slug) {
        setEventType(await apiFetch<EventType>(
          `/api/public/${data.username}/${data.event_slug}`
        ).catch(() => null));
      }
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  async function fetchAvailableSlots(date: Date) {
    if (!token) return;
    const request = ++slotRequests.latest;
    setSlotsLoading(true);
    setSlotsError(false);
    setSelectedSlot(null);
    try {
      // Booking-scoped availability: the current booking doesn't count
      // against its own replacement times or the daily cap.
      const data = (await Promise.all(slotDates(date).map((dateStr) => apiFetch<AvailableSlot[]>(
        `/api/public/bookings/${bookingId}/slots?date=${dateStr}&token=${encodeURIComponent(token)}`
      )))).flat();
      if (request !== slotRequests.latest) return;
      setAvailableSlots(data);
    } catch (e: any) {
      if (request !== slotRequests.latest) return;
      console.error("Failed to fetch slots:", e);
      setAvailableSlots([]);
      setSlotsError(true);
    } finally {
      if (request === slotRequests.latest) setSlotsLoading(false);
    }
  }

  async function handleReschedule(formData: BookingFormData) {
    if (!selectedDate || !selectedSlot || !booking || !token) return;

    // The selection is the slot's ISO start, so what was picked is what gets booked.
    const selectedSlotObj = availableSlots.find((slot) => slot.start === selectedSlot);
    if (!selectedSlotObj) return alert(tb("slotGone"));

    setBookingLoading(true);
    try {
      await apiFetch(
        `/api/public/bookings/${bookingId}/reschedule?token=${encodeURIComponent(token)}`,
        {
          method: "POST",
          body: JSON.stringify({
            visitor_name: formData.name,
            visitor_email: formData.email,
            visitor_notes: formData.notes || null,
            visitor_phone: formData.phone || null,
            visitor_company: formData.company || null,
            visitor_url: formData.url || null,
            starts_at: selectedSlotObj.start,
            timezone: guestTimeZone(),
          }),
        }
      );
      setRescheduled(true);
    } catch (e: any) {
      if (e?.status === 400 && booking.price_cents != null && new Date(booking.starts_at).getTime() - Date.now() <= 24 * 3600_000) {
        return setTooLate(true);
      }
      alert(tc(`errors.${errorKind(e)}`));
      fetchAvailableSlots(selectedDate);
    } finally {
      setBookingLoading(false);
    }
  }

  if (loading) {
    return <ClockLoader fullscreen size="lg" label={t("loading")} />;
  }

  if (!token) {
    return (
      <div role="main" className="min-h-screen bg-[#f5f5f7] flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <h1 className="text-2xl font-bold mb-2">{t("invalidLinkTitle")}</h1>
          <p className="text-muted-foreground mb-4">
            {t("reschedule.invalidLinkBody")}
          </p>
        </div>
      </div>
    );
  }

  if (error && isOutage(error)) return <LoadFailed />;

  if (!booking) {
    return (
      <div role="main" className="min-h-screen bg-[#f5f5f7] flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <h1 className="text-2xl font-bold mb-2">{t("notFoundTitle")}</h1>
          <p className="text-muted-foreground mb-4">
            {t("notFoundBody")}
          </p>
        </div>
      </div>
    );
  }

  if (booking.status !== "confirmed") {
    return (
      <div role="main" className="min-h-screen bg-[#f5f5f7] flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-2">{t("reschedule.cannotTitle")}</h1>
          <p className="text-muted-foreground mb-4">
            {t("reschedule.cannotBody")}
          </p>
        </div>
      </div>
    );
  }

  if (!rescheduled && (tooLate || (booking.price_cents != null && !booking.refund_eligible))) {
    return (
      <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <h1 className="text-2xl font-bold mb-2">{t("reschedule.cannotTitle")}</h1>
          <p className="text-muted-foreground mb-4">
            {t("reschedule.paidTooLate")}
          </p>
        </div>
      </div>
    );
  }

  if (rescheduled && selectedSlot) {
    const booked = describeSlot(selectedSlot, locale);
    return (
      <div role="main" className="min-h-screen bg-[#f5f5f7] relative overflow-hidden flex items-center justify-center">
        <div className="absolute top-1/4 left-1/3 w-[400px] h-[400px] bg-green-200/30 rounded-full blur-3xl" />
        <div className="max-w-md w-full mx-4 bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl shadow-lg shadow-black/[0.03] p-8 text-center relative">
          <div className="w-16 h-16 bg-green-500/10 backdrop-blur-sm rounded-2xl flex items-center justify-center mx-auto mb-5">
            <CheckCircle2 className="h-8 w-8 text-green-600" />
          </div>
          <DoneHeading className="text-2xl font-bold tracking-tight mb-6">{t("reschedule.doneTitle")}</DoneHeading>
          <div className="space-y-1 mb-6">
            <p className="font-medium">{booking.event_type_name}</p>
            <p className="text-sm text-muted-foreground">{booked.date}</p>
            <p className="text-sm text-muted-foreground">{booked.time}</p>
            <p className="text-xs text-muted-foreground">
              {timeZoneLabel(new Date(selectedSlot))}
            </p>
          </div>
          <p className="text-sm text-muted-foreground mb-6">
            {t("reschedule.doneBody")}
          </p>
          <Link href={`/book/${booking.username}`}>
            <Button variant="outline" className="w-full">
              <ArrowLeft className="h-4 w-4 mr-2" />
              {tb("backToProfile")}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div role="main" className="min-h-screen bg-[#f5f5f7] relative overflow-hidden py-8">
      <div className="absolute top-0 right-1/4 w-[500px] h-[500px] bg-blue-200/20 rounded-full blur-3xl" />
      <div className="absolute bottom-0 left-1/4 w-[400px] h-[400px] bg-orange-200/15 rounded-full blur-3xl" />

      <div className="relative container mx-auto px-4 max-w-5xl">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <RefreshCw className="h-5 w-5 text-blue-500" />
            <h1 className="text-3xl font-bold tracking-tight">{t("reschedule.title")}</h1>
          </div>
          <div className="flex items-center gap-4 text-muted-foreground flex-wrap">
            <div className="flex items-center gap-1.5">
              <Clock className="h-4 w-4" />
              <span>{t("minutes", { count: booking.duration_minutes })}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="h-4 w-4" />
              <span>
                {t("reschedule.currently", {
                  date: new Date(booking.starts_at).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" }),
                  time: new Date(booking.starts_at).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" }),
                })}
              </span>
            </div>
          </div>
          <p className="mt-2 text-muted-foreground">
            {t("reschedule.intro", { name: booking.event_type_name, host: booking.host_name || booking.username })}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.rich("reschedule.noTimeWorks", {
              link: (chunks) => (
                <Link
                  href={`/bookings/${bookingId}/cancel?token=${encodeURIComponent(token)}`}
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl shadow-lg shadow-black/[0.03] p-6">
            <h2 className="text-lg font-semibold tracking-tight mb-4">{t("reschedule.pickDate")}</h2>
            <CalendarPicker
              selectedDate={selectedDate}
              onDateSelect={selectDate}
            />
          </div>

          <div className="space-y-6">
            {selectedDate ? (
              <>
                <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl shadow-lg shadow-black/[0.03] p-6">
                  <h2 className="text-lg font-semibold tracking-tight mb-1">{tb("availableTimes")}</h2>
                  <p className="text-sm text-muted-foreground mb-1">
                    {selectedDate.toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
                  </p>
                  {slotsError ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <p className="text-sm text-muted-foreground mb-3">
                        {tb("slotsFailed")}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => fetchAvailableSlots(selectedDate)}
                      >
                        {tc("retry")}
                      </Button>
                    </div>
                  ) : (
                    <TimeSlots
                      slots={availableSlots}
                      date={selectedDate}
                      selectedSlot={selectedSlot}
                      onSlotSelect={setSelectedSlot}
                      loading={slotsLoading}
                    />
                  )}
                </div>

                {selectedSlot && (
                  <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl shadow-lg shadow-black/[0.03] p-6">
                    <h2 className="text-lg font-semibold tracking-tight mb-4">{t("reschedule.confirmDetails")}</h2>
                    <BookingForm
                      onSubmit={handleReschedule}
                      loading={bookingLoading}
                      collectPhone={eventType?.collect_phone}
                      requirePhone={eventType?.require_phone}
                      collectCompany={eventType?.collect_company}
                      requireCompany={eventType?.require_company}
                      collectUrl={eventType?.collect_url}
                      requireUrl={eventType?.require_url}
                      defaultValues={{
                        name: booking.visitor_name,
                        email: booking.visitor_email,
                        notes: booking.visitor_notes || "",
                        phone: booking.visitor_phone || "",
                        company: booking.visitor_company || "",
                        url: booking.visitor_url || "",
                      }}
                      submitLabel={t("reschedule.submit")}
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl shadow-lg shadow-black/[0.03] py-12 text-center text-muted-foreground">
                {tb("selectDatePrompt")}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
