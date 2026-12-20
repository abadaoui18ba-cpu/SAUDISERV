/**
 * Choices shown as pills or swatches: the radio or checkbox itself lies invisible over its whole
 * label, so the pill is what shows and the input is what is clicked, focused and read out.
 * The label needs `relative`.
 */
export const COVER = 'absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-full opacity-0';

/** A keyboard focus ring on the label of a covering input. */
export const FOCUS = 'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tape has-[:focus-visible]:outline-dashed';
