import JsBarcode from 'jsbarcode';

/** The bars of a barcode, with 1 for ink and 0 for paper. */
export function barcodeBars(code: string, format: 'CODE128' | 'EAN13'): string {
  const result: { encodings?: { data: string }[] } = {};
  JsBarcode(result, code, { format });
  const bars = result.encodings?.map((part) => part.data).join('');
  if (!bars) throw new Error(`"${code}" can't be printed as a barcode`);
  return bars;
}
