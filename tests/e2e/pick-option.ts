import type { Locator } from "@playwright/test";

export async function pickOption(control: Locator, choice: string | {label:string}) {
  await control.click();
  const list = control.page().getByRole("listbox");
  const option = typeof choice === "string"
    ? list.locator('[role="option"][data-value="' + choice + '"]')
    : list.getByRole("option", {name:choice.label, exact:true});
  await option.click();
}
