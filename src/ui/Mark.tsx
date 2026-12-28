/** The letter of a section, or the number of an exercise in it, such as "B" or "B2". */
export const Mark = ({ children }: { children: string }) => (children ? <><span className="mark">{children}</span> </> : null);
