# Adarsh Avasiya School ERP

Next.js 14 + TypeScript + Supabase + Vercel. Admin-only fee management portal.

## 1. Supabase
1. Create a project at supabase.com.
2. SQL Editor: paste and run `supabase/schema.sql` (creates tables, rules, security, billing and payment functions, seed data).
3. Authentication > Users > Add user: `admin@adarshschool.com` with a strong password (tick auto-confirm).
4. SQL Editor: run
   `insert into user_roles (user_id, role) select id, 'admin' from auth.users where email = 'admin@adarshschool.com';`
   Without this row the login works but no data is visible (by design).
5. Authentication > Providers > Email: turn OFF "Allow new users to sign up" so only you can create accounts.
6. Settings > API: copy the Project URL and the `anon public` key.

## 2. Run locally (optional)
```
cp .env.example .env.local   # fill in the two values
npm install
npm run dev
```

## 3. Deploy on Vercel
1. Push this folder to a GitHub repo (do not commit `.env.local`), then Vercel > Add New Project > import it.
2. Add environment variables BEFORE the first deploy:
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Deploy.

## 4. First-time setup in the app
1. Setup: check classes, add vehicle routes/areas, check fee heads.
2. Setup > Fee structure: for 2026-27 add School Fee per class, Hostel Fee per class, Vehicle Fee per route, and special fees (Books, Tie & Belt, Republic Day = January, Independence Day = August...).
3. Students: add or import from Excel (download the template on that page).
4. Concessions: add any student concessions BEFORE generating bills (generated charges are never changed).
5. Billing: generate the months you need.
6. Collect Fees: search a student, record payment, print the receipt.

## Rules enforced in the database
- Hostel fee includes school fee; hostellers get no vehicle fee and cannot be given a route.
- One charge per student / year / fee head / month (no duplicates).
- Generated charges cannot be edited. Fee changes affect only future charges.
- Outstanding counts only charges due up to today; future charges are excluded.
- Payments are recorded and allocated oldest-due-first in one transaction (all or nothing).

## Notes
- Payment modes are Cash and UPI. For cash-only, change the `payment_mode` check in `supabase/schema.sql` to `check (payment_mode = 'cash')` and remove the UPI option in `app/collect/page.tsx`.
- Supabase returns at most 1000 rows per request by default; the student list is fine for ~500 students.
- Back up regularly (Supabase > Database > Backups).
