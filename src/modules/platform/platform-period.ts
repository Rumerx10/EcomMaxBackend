import { Prisma } from '../../generated/prisma/client.js';
import {
  addMonths,
  fromLocal,
  key,
  startOfLocalDay,
  TIMEZONE,
} from '../analytics/period.js';

// Calendar months in Bangladesh time, as the stores' own dashboards count them.
export const monthStarts = (now = new Date()) => {
  const today = startOfLocalDay(now);
  const local = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1),
  );
  return {
    thisMonth: fromLocal(local),
    lastMonth: fromLocal(addMonths(local, -1)),
    // The last 12 months, this one included: where they start, and their "YYYY-MM" keys.
    yearFrom: fromLocal(addMonths(local, -11)),
    months: Array.from({ length: 12 }, (_, i) =>
      key(addMonths(local, i - 11)).slice(0, 7),
    ),
  };
};

// The local "YYYY-MM" a timestamp column falls in.
export const monthOf = (column: Prisma.Sql) =>
  Prisma.sql`to_char(date_trunc('month', (${column} AT TIME ZONE 'UTC') AT TIME ZONE ${TIMEZONE}), 'YYYY-MM')`;
