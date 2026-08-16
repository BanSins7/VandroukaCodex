VANDROUKA mobile polish — reference viewport 380x678

Fixed from the supplied phone screenshots:
- Trip route: Add stop CTA uses the full phone width instead of leaving an empty half-row.
- Locations: removed the accidental ~460px flex-basis on mobile filters; category/city/search are compact, full-width and adjacent; duplicate category chips are hidden on narrow phones.
- Calendar: mobile uses one readable day column per swipe instead of squeezing 3 columns into 380px.
- Chat: title/header and search toolbar no longer compete for the same row; toolbar moves below the title on phones. Long Alesya replies can use the available chat width.
- Personal dashboard: bottom bar now has the correct 3-column grid; icons and labels are centered.

Apply by extracting over C:\vandrouka with file replacement.
No QA runner is required. Restart/rebuild the client after applying.
