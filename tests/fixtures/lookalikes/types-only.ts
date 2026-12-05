let response: Response | undefined;
type Alias = Response;
interface Holder { value: ReadableStream }
export function f(r: Response): Alias | Holder | undefined {
  return response ?? r;
}
