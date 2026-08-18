/**
 * Analysis-only public protocol declarations for the published Typert generator.
 * Runtime and package compilation continue to resolve the npm package directly.
 */
declare module '@deepseek-ai/dsh-typert-protocol' {
  /** Analysis-only Host/wire association used by installed declaration merges. */
  interface TypertLookup<Host, Wire> {
    readonly __host: Host
    readonly __wire: Wire
  }

  /** Analysis-only Context/wire association used by installed declaration merges. */
  interface TypertContext<Wire> {
    readonly __wire: Wire
  }

  interface TypertLookupMap {}
  interface TypertContextMap {}
  interface TypertRemoteMap {}
  interface TypertRemoteNamespaceMap {}

  /** Minimal base surface used by the extracted balance service. */
  abstract class TypertRemoteService<out T = never> {
    protected readonly ctx: import('@deepseek-ai/cordis').Context
    protected constructor(ctx: import('@deepseek-ai/cordis').Context, serviceKey: string)
  }

  /** Standard method decorator marker recognized by Typert analysis. */
  function Remote<This extends object, Args extends unknown[], Result>(
    method: (this: This, ...args: Args) => Result,
    context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => Result>,
  ): void
}
