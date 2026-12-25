const pips = ['', '4', '26', '246', '0268', '02468', '023568'];
const words = ['', 'one', 'two', 'three', 'four', 'five', 'six'];

// The spots on one face, on a three by three grid.
export const Pips = ({ value }) => [...pips[value]].map(n =>
  <i key={n} style={{ gridArea: (1 + Math.floor(n / 3)) + ' / ' + (1 + n % 3) }} />);
export const word = value => words[value];

const rows = [
  [[1], '100'], [[5], '50'],
  [[1,1,1], '300'], [[2,2,2], '200'], [[3,3,3], '300'], [[4,4,4], '400'], [[5,5,5], '500'], [[6,6,6], '600'],
  ['Four of a kind', '1,000'], ['Five of a kind', '2,000'], ['Six of a kind', '3,000'],
  ['Straight, 1 to 6', '1,500'], ['Three pairs', '1,500'], ['Two triplets', '2,500'],
];

export function ScoreSheet() {
  return <dl className="fk-sheet" aria-label="What scores">{rows.map(([what, points]) => <div key={what}>
    <dt>{typeof what === 'string' ? what : <span role="img" aria-label={what.map(word).join(', ')}>
      {what.map((d, i) => <span className="fk-mini" key={i}><Pips value={d} /></span>)}</span>}</dt>
    <dd>{points}</dd>
  </div>)}</dl>;
}
