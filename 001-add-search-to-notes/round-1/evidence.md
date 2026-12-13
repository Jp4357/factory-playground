## Before

`main` at 5108ec2, with four notes: "Buy milk" (body "and eggs"), "Sale" ("50% off shoes"),
"Meeting notes" ("Discuss the MILK budget with the team") and "Ideas for the factory".
The list page has no way to search; `/?q=milk` and `/?q=zzz` show the same full list.

## After

This PR, same database, same pages, 900×640:

- **list**: a "Search notes" box with a Search button sits above the list; with no query all four notes show.
- **search-milk**: `/?q=milk` keeps "milk" in the box and shows only "Meeting notes" (body has "MILK",
  so matching ignores case) and "Buy milk" (title).
- **search-none**: `/?q=zzz` shows "No matching notes for "zzz"." with a Clear search link.

Also checked by hand in a browser: typing `eggs` and pressing Enter finds "Buy milk" (match in the
body), `/?q=50%25` finds only "Sale" (`%` is matched literally), and a blank query shows every note.

## Not shown

Mobile width and the API-down error state. Captured by hand for this PR, which was built before
the factory required before/after proof.
