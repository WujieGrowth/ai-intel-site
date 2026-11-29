/** A search hides the homepage source strip. Topic and priority filters do not. */
export function sourceStripHidden(query: string): boolean {
  return query.trim().length > 0;
}
