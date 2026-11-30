# Year Planner: domain language

Terms used in the code (`index.html`) and in conversations about it. When a word here is used, it means exactly this.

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

## Navigation

**Default year**
: The planner year the page opens on: the one that holds the date three months from today. With January, that's next year from October onward.

**Today**
: Opens today's day view. A day view always belongs to the planner year that holds its date, so "Back to year" returns there.
