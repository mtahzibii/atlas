// FLOW-10/11, UNIT-07: clearly labelled UI fixtures, never production records.
export const steps = ["دریافت سفارش", "دریافت قطعات", "نصب سخت‌افزار", "صحت سخت‌افزار", "نصب نرم‌افزار", "صحت نرم‌افزار", "اجرای ATP", "ثبت مستندات", "کنترل نهایی"];
export const tasks = [
  { id: "HB-A150-05-00123", model: "PBH-A150", customer: "مشتری نمونه الف", step: "نصب سخت‌افزاری", status: "در حال انجام", priority: "بالا", progress: 28 },
  { id: "AF-A080-05-00124", model: "PBA-A080", customer: "مشتری نمونه ب", step: "صحت نصب نرم‌افزار", status: "منتظر تایید", priority: "عادی", progress: 62 },
  { id: "EN-4U3536A-05-00125", model: "PE-4U3536A", customer: "پیش‌تولید", step: "دریافت قطعات", status: "در انتظار", priority: "عادی", progress: 12 },
];
