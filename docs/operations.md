# Operations

What the person running Khayt does by hand. Commands run from the project folder; `psql` connects
as the database owner (`DATABASE_OWNER_URL` in `.env`), never as the app's role.

## The Hijri months

The dashboard's Ramadan and Eid notices (decision 196) read `hijri_months`: the first day of each
Hijri month from 1447 to 1461 AH (2025 to 2039), by the Umm al-Qura calendar. The app can't change
the table.

When the moon sighting moves the start of a month, correct its row, for example Ramadan 1448
starting a day later than the calendar says:

```sql
UPDATE hijri_months SET starts_on = '2027-02-09' WHERE year = 1448 AND month = 9;
```

Eid al-Fitr is the first day of month 10 (Shawwal). Before 1461 AH ends, add the next years' rows
the same way (`INSERT INTO hijri_months (year, month, starts_on) VALUES (...)`), one per month.
