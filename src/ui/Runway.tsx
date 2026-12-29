type Props = { state: 'good' | 'soon' | 'out' | 'none'; words: string };

/** How far a plan goes. The words say it, and the color only helps to find it in a long list. */
export const Runway = ({ state, words }: Props) => <span className="runway" data-state={state}><i aria-hidden="true" />{words}</span>;
