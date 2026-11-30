# Year Planner

A one-page year-at-a-glance calendar: people put events on days, shade days by type, see holidays, and print or exchange the year with Outlook.

## Language

### Events and time

**Event**:
Something on the calendar with a title, a type, notes, and a span. Either all day or timed.
_Avoid_: appointment, entry, item

**Span**:
The run of days an event covers, from its **first day** to its **last day**, inclusive. Most events have a span of one day.
_Avoid_: range, duration (for the day count)

**Multi-day event**:
An event whose span is longer than one day, such as a trip from Mar 3 to Mar 7. It is still a single event, not one event per day.
_Avoid_: long event, banner event

**Timed multi-day event**:
A timed event that ends on a later day than it starts, such as a 10 pm to 6 am red-eye flight. Its start time belongs to the first day and its end time to the last day.

**Wall time**:
The date and clock time of an event in its own time zone, before it is converted to the display time zone.

**Display time zone**:
The time zone that times are shown in: the computer's time zone, or one chosen in Settings.

### Repeating

**Series**:
A repeating event: one event with a repeat rule that puts it on many dates. Every occurrence of a multi-day series has the same span length unless that occurrence was changed on its own.
_Avoid_: recurrence (for the event itself)

**Occurrence**:
One date's instance of an event. A one-off event has one occurrence; a series has one per date in its pattern. An occurrence of a multi-day series covers several days but is still one occurrence.

**Exception**:
A change to a single occurrence of a series: removed, moved, kept on a holiday, or given different details (including a different span length).

### Holidays

**Holiday**:
A day off from the holiday list, either on its date or an observed weekday.

**Holiday warning**:
A flag shown when an event's first day lands on a holiday. Later days of a multi-day event never cause one.

**Holiday rule**:
What a series does when an occurrence's first day lands on a holiday: keep it (and warn), skip it, or move it to the workday before or after.

**Move**:
Shifting one event, or one occurrence of a series, to another date. A multi-day event moves as a whole and keeps its span length.

**Keep**:
Acknowledging that an event or occurrence stays on a holiday, which silences its holiday warning.
_Avoid_: ignore, dismiss
