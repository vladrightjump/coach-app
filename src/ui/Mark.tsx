/** The letter of a section, or what stands before an exercise in it: "B2" next to its name, "Minute 2" above it. */
export const Mark = ({ children }: { children: string }) => (children ? <><span className="mark" data-above={children.length > 3}>{children}</span> </> : null);
