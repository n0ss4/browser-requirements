export function Share(props: { title: string }) {
  return <button onClick={() => navigator.share({ title: props.title })}>{props.title}</button>;
}
