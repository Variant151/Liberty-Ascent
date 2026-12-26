/** How every tool shows money and compares pay periods. */

/** Whole dollars, such as $1,250. Anything unclear shows as $0. */
export const usd = value => `$${Math.round(Number(value) || 0).toLocaleString('en-US')}`;

export const PAYMENTS_PER_YEAR = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12, yearly: 1 };
