# First run

Fenu opens a useful Board from one number: the monthly budget, plus a currency.

## The one step

The start page asks “How much is this month?” The amount is focused. The person enters it and can change the currency. Open my board creates the book. Amounts outside 0.01 to 1,000,000,000 stay on this page, with the message on the amount field and focus back on that field.

The bottom nav, the plan badge, and the avatar are hidden on a first visit, so this is the only step. Entries does not offer a second start button.

There is no book-name field, no profile picker, and no empty allocation grid on this path. The book is named “My book”. The project is named for the month, such as “December”. A second book or a second project in the same month gets a distinct name, such as “My book 2” or “December 2”. Both can be renamed later.

A first visit has no way to cancel, because there is no book to return to. Adding a book or a project later shows “Not now”. From the first visit, Look at an example still opens the sample book.

## What gets created

The default starter is Household: Home & bills, Food & groceries, Getting around, Family & fun, and A little extra. Those five share the monthly number as 40, 25, 15, 10, and 10 percent. The last share takes whatever cents remain, so the allocations add up to the amount exactly.

A new project inside an existing book keeps that book’s profile. Just me shares 45, 25, 10, 12, and 8. Team shares 35, 25, 15, 15, and 10. The same remainder rule applies. The start page says, in plain words, that those shares are already in place and can be changed later.

Currency is stored on the new book. A first book takes it from the browser locale when that region maps to a supported code, so en-SG starts on SGD. A new project in an existing book uses that book’s currency. Supported codes are USD, EUR, GBP, CAD, AUD, SGD, and NZD. A missing currency still means US dollars, so older books stay valid. An unknown code is rejected. Entries, activity, the add-entry form, budget details, statement import, and exports read the same code.

## The month

The project period is the calendar month of the day the book is created, from the first day through the last. A December book is “December”, not a single day.

Books already saved in the browser are migrated, not replaced. A month whose start and end are the same day, and whose period is that month, opens to the real month. Expenses, categories, notes, and ids stay. A chosen range stays. An undated book stays. If the full month would overlap another period in the same book, the one-day range is left as it was saved.

## Later

Category amounts, the book name, and the project name are edited in the existing budget and book screens. This path does not change the entry form, statement import, or the bottom navigation.
