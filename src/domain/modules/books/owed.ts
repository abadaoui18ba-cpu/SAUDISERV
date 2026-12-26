/** What customers still owe on orders they have (decision 464): by how long ago the order was handed over, and a word to remind them. */

export const OWED_LATE_DAYS = 30;
export const AGES = ['new', 'late', 'old'] as const;
export type Age = (typeof AGES)[number];

/** Up to 30 days, 31 to 60, more. */
export function ageOf(days: number): Age {
  return days <= OWED_LATE_DAYS ? 'new' : days <= OWED_LATE_DAYS * 2 ? 'late' : 'old';
}

/** The reminder, in the customer's language: about their own order, so it needs no consent to offers. The amount is written as the page writes it. */
export function reminderText(o: { language: 'ar' | 'en'; name: string; number: string; shop: string; amount: string }): string {
  return o.language === 'ar'
    ? `السلام عليكم ${o.name}، نذكّركم بالمبلغ المتبقي على الطلب ${o.number} لدى ${o.shop}: ${o.amount}. يمكن السداد في المعرض أو بالتحويل. شاكرين تعاملكم.`
    : `Hello ${o.name}, a reminder of the balance on order ${o.number} at ${o.shop}: ${o.amount}. You can pay at the showroom or by transfer. Thank you.`;
}
