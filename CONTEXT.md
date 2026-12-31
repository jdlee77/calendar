# Year Planner: domain language

Terms used in the code (`index.html`) and in conversations about it. When a word here is used, it means exactly this.

## Calendars

**Calendar**
: One separate set of events with its own settings: holiday list, event types, colours, background and every other setting. The person can keep several (a personal one, a team one, a school one) and works on one at a time. Nothing in one calendar shows in another. Not the same as a **calendar year**, which is a span of dates.
: The first calendar has the id `main` and keeps the planner's original browser storage names and account collection, so a planner set up before there were several calendars is that calendar, unchanged. Others store under the same names with `.<id>` added, and in the account under `cal/<id>`.
_Avoid_: workspace, profile, project, planner (for one calendar)

**Open calendar**
: The calendar being worked on. Everything the planner shows, prints, imports, exports, backs up and undoes is about the open calendar only. Which one is open is remembered per browser; the list of calendars is saved with the account when the planner runs inside Claude.

## Years

**Calendar year**
: January 1 to December 31. Date keys (`2027-03-15`), holiday rules (`ruleDate(r, y)`, `holidays(y)`) and a holiday rule's "First year" are always in calendar years.

**Planner year**
: The 12 months the planner shows, prints and exports as one unit. It starts on the 1st of the **Year starts in** month (`prefs.yearStart`, 0 = January, the default) and is named by the calendar year it starts in. With September, planner year 2026 runs from Sep 1, 2026 to Aug 31, 2027. With January, a planner year is the same as a calendar year.
: `S.year` and the `#year-2026` URL hold a planner year. Helpers: `pRange(y)` gives its first and last date, `pMonth(y, i)` gives its i-th month, `pYearOf(dateKey)` gives the planner year a date belongs to, and `pHolidays(y)` gives the holidays from both calendar years it touches.
: A planner year that starts in a month other than January is a **split year**, labelled `2026–27` (`pLabel`). The end year has two digits, or four across a century (`2099–2100`). File names use a hyphen (`2026-27`). Month headings in a split year show the year on the first month and on January.
: PDF "From / Through" months are positions in the planner year (0 = its first month), not calendar months.

**Numbering year**
: The year a week number belongs to. It can differ from the calendar year of some of the week's days (Dec 29 can fall in week 1 of the next year). A numbering year is not a planner year: week numbers don't restart when a split planner year starts.

## Weeks

**Week start**
: The weekday every week row begins on: Sunday or Monday. It also decides which week-numbering system is used.
_Avoid_: First day, first weekday

**Week row**
: One line of seven day boxes in a month grid, beginning on the week start. A week that crosses a month boundary appears as a week row in both months.
_Avoid_: Line, calendar row

**Week number**
: The position of a week in its numbering year. With a Monday week start it is the ISO 8601 week (week 1 contains the year's first Thursday). With a Sunday week start, week 1 is the week that contains January 1. Every week row has exactly one week number.
_Avoid_: Week of year, KW, calendar week

## Events and time

**Event**
: Something on the calendar with a title, a type, notes, and a span. Either all day or timed.
_Avoid_: appointment, entry, item

**Batch**
: The events added together by one Outlook import, one yearly-dates import or one merge restore. Each source remembers its last batch, even across a reload, and one Undo removes it. A replace restore is undone differently: Undo brings back the whole calendar and settings from before, kept in the browser until the next restore. When the browser has no room for that copy, the restore still happens and says it can't be undone.
_Avoid_: import job, transaction

**Descriptive fields**
: What an event says and how it looks: title, notes, location, type, color, text size, position, and for a yearly date its kind and since-year. They travel through the form, spreadsheets, .ics files, yearly-date lines and backups, and any of them can differ on one date of a repeating event. One field table in the code owns them: their defaults, the spellings accepted on import, the column or property each format uses, and their length limits.
_Avoid_: attributes, metadata, display fields

**Scheduling fields**
: When an event happens: date, span, start and end, all day, repeat rule, time zone, and one-date changes. They are handled by the date and repeat logic, not the descriptive field table.
_Avoid_: timing, schedule data

**Span**
: The run of days an event covers, from its **first day** to its **last day**, inclusive. Most events have a span of one day; the longest allowed is 366 days.
_Avoid_: range, duration (for the day count)

**Multi-day event**
: An event whose span is longer than one day, such as a trip from Mar 3 to Mar 7. It is still a single event, not one event per day, and it appears in every day it covers.
_Avoid_: long event, banner event

**Timed multi-day event**
: A timed event that ends on a later day than it starts, such as a 10 pm to 6 am red-eye flight. Its start time belongs to the first day and its end time to the last day. Its days are counted in the display time zone.

**Wall time**
: The date and clock time of an event in its own time zone, before it is converted to the display time zone.

**Display time zone**
: The time zone that times are shown in: the computer's time zone, or one chosen in Settings.

**Day box**
: One date's square on the year view and on PDF year and month pages. It holds the date, colour bands (holiday first, then shaded event types, at most four, or weekend shading when there are none), the events placed by position, "+N more" when they don't all fit, and the holiday name at the foot. The screen has room for three events; paper fits as many as the box's height allows at each event's text size. Either way, the events left out are the last ones in position order, and "+N more" goes in the group of the first one left out. Day pages are not day boxes.
_Avoid_: cell, square, tile

**Text color**
: The color of an event's title in day boxes on the year view and PDF year and month pages. Like **text size** and **position**, an event either has its own or, stored as no value, follows its **event type's text color**; with neither, titles use the usual ink. One date of a series stores 'type' to follow the type. Kept in backups and the account; not in spreadsheets or .ics files.
_Avoid_: font color, ink (in conversation)

**Position**
: Where an event's title sits in its day box: top, middle or bottom. Like **text size**, an event either has its own position or, stored as no value, follows its **event type's position** (top unless set), so a whole group can be moved at once. One date of a series stores 'type' to follow the type. Top events stack under the date, bottom events sit above the holiday name, and middle events are centered in the space between. It applies to the year view and the year and month pages of PDFs, not to day pages.
_Avoid_: alignment, placement

**Text size**
: How big an event's title shows in day boxes: 1 largest (and bold), 2 normal, 3 smallest. An event either has its own text size or, stored as no value, follows its **event type's text size**, so a whole group (all birthdays, say) can be changed at once in Settings while single events keep their own. A type's size is normal unless set. One date of a series stores 0 to follow the type. It applies to the year view and the year and month pages of PDFs, not to day pages. Spreadsheets carry an event's own size in a Text Size column (blank follows the type); .ics files in X-YEARPLANNER-TEXT-SIZE.
_Avoid_: priority, importance, font size

## Repeating

**Series**
: A repeating event: one event with a repeat rule that puts it on many dates. Every occurrence of a multi-day series has the same span length unless that occurrence was changed on its own. An occurrence must end before the next one starts.
_Avoid_: recurrence (for the event itself)

**Occurrence**
: One date's instance of an event. A one-off event has one occurrence; a series has one per date in its pattern. An occurrence of a multi-day series covers several days but is still one occurrence.

**Exception**
: A change to a single occurrence of a series: removed, moved, kept on a holiday, or given different details (including a different span length).

**Yearly date**
: A yearly all-day series made by the Birthdays & more import, of one kind: birthday, anniversary, memorial, or other. It may know the year it started; then each occurrence counts the years: "Sam Lee’s 40th birthday", "Mom & Dad’s 25th anniversary", "Remembering Grandpa Joe (11 years)", "Moved to Portland (7 years)". Each kind has its own event type. A Feb 29 date falls on Feb 28 in other years. Yearly dates never raise a holiday warning.
_Avoid_: occasion, special day

**Birthday**
: A yearly date of the birthday kind. Its count is the age the person turns.

## Holidays

**Holiday**
: A day off from the holiday list, either on its date or an observed weekday.

**Holiday warning**
: A flag shown when an event's first day lands on a holiday. Later days of a multi-day event never cause one.

**Holiday rule**
: What a series does when an occurrence's first day lands on a holiday: keep it (and warn), skip it, or move it to the workday before or after.

**Move**
: Shifting one event, or one occurrence of a series, to another date. A multi-day event moves as a whole and keeps its span length.

**Keep**
: Acknowledging that an event or occurrence stays on a holiday, which silences its holiday warning.
_Avoid_: ignore, dismiss

## Command Center

**Command Center**
: The one-page summary of a planner year: headline numbers, charts, coming events, the longest multi-day events, and places. Its heading is a name the person picks, "Commander's View" until they change it.
_Avoid_: dashboard, overview, stats page

**Sitrep**
: A situation report in the Command Center: the open calendar's events in a period (the next 7, 14 or 30 days, a month, the planner year, or chosen dates), grouped by day, with any holidays. An event is listed once, on its first day in the period; one that began earlier is marked as continuing. It can leave out event types, locations, notes and holidays, and is printed as a PDF or copied as plain text. Its choices are remembered in this browser, not in the calendar.
_Avoid_: report, briefing, agenda A sitrep prints in one of four **sitrep layouts**: compact list, daily agenda, run sheet or week grid.

**Location**
: Where an event happens, as the person typed it or as Outlook sent it. Older events may carry it as a "Location:" first line in their notes.
_Avoid_: address, venue

**Place**
: One location as the Command Center groups it: every event whose location reads the same, ignoring case and spacing.

**Busy day**
: A day with at least one event on it, counting every day of a multi-day event.

**Days away**
: The days covered by multi-day events in a planner year, each day counted once.

## Look

**Day picture**
: A picture on one date's day box, from the open-source Twemoji set, such as a cake on a birthday. It sits over the calendar background and the box's shading and under its text, on the year view and on PDF year and month pages, with its own transparency (60% unless changed, at most 90%). It blends into what's behind it (a multiply blend, so the background's colors show through and tint it), on screen and in the PDF alike; in dark mode the screen uses a screen blend, which suits dark paper. It can be on one date, or on the same month and day every year; a date's own picture wins over a yearly one. An **event type** can have a default picture, and an **event** can have its own picture or none, which applies to every date of a series. A day box shows the date's own picture if it has one (which can also be "no picture"), otherwise the picture of the first event on its first day that has one, its own or its type's, taking events in **position** order. Day pictures are part of the open calendar's settings, so they travel in backups and with the account. Pages that show one carry a Twemoji credit line. Settings can hide them all.
_Avoid_: sticker, icon, decoration

**Calendar background**
: A color or picture behind the year sheet and behind PDF year and month pages, under a wash of the paper color (the fade, 70% unless changed, at most 95%) so the calendar stays readable. The screen and the PDF draw the same look; only the paper differs (dark on screen in dark mode, white on paper). A picture is stored in this browser only; a picture found on Wikimedia Commons always keeps its credit, which shows under the calendar and prints on the page.
_Avoid_: wallpaper, theme

## Navigation

**Default year**
: The planner year the page opens on: the one that holds today.

**Today**
: Opens today's day view. A day view always belongs to the planner year that holds its date, so "Back to year" returns there.
