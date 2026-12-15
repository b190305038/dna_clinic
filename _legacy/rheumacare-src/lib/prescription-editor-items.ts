import type { PrescriptionItemInput } from '@workspace/api-client-react';

export type EditablePrescriptionItem = Partial<PrescriptionItemInput> & {
  formKey: string;
  selectedDrugLabel?: string;
};

export function createEditablePrescriptionItem(
  item: Partial<PrescriptionItemInput> = {},
  selectedDrugLabel?: string,
  formKey: string = crypto.randomUUID(),
): EditablePrescriptionItem {
  return { ...item, formKey, selectedDrugLabel };
}

export function removeEditablePrescriptionItem(
  items: EditablePrescriptionItem[],
  index: number,
): EditablePrescriptionItem[] {
  return items.filter((_, itemIndex) => itemIndex !== index);
}

export function toPrescriptionItemInput(item: EditablePrescriptionItem): PrescriptionItemInput {
  const { formKey: _formKey, selectedDrugLabel: _selectedDrugLabel, ...input } = item;
  return input as PrescriptionItemInput;
}