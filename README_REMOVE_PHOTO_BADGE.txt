Vandrouka v3.1.3 — remove public catalog photo license badge

Changed:
- client/src/components/screens/CatalogScreenClient.tsx
- client/src/components/screens/CatalogScreenClient.module.scss

Result:
- Removes the visible "Belarus.travel · proprietary-approved" overlay from public /catalog cards.
- Keeps the normal belarus.travel source link in the card footer.
- Does not remove photo source/license metadata from PostgreSQL/admin/import logic.

Install:
1. Copy archive contents over C:\vandrouka\
2. Rebuild frontend:
   cd C:\vandrouka\client
   Remove-Item -Recurse -Force .next -ErrorAction SilentlyContinue
   npm run build:prod
   npm start
