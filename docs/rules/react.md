# React and hooks

## Hooks

- Call hooks only at the top level of a component or custom hook. Never in conditions, loops, callbacks or after an early return.
- Keep render pure. No side effects, no changes to props or state, and no reading or writing `ref.current`.
- List every dependency. Never disable `exhaustive-deps`; restructure the code instead.

### `useEffect`

Use it only to sync with something outside React: a `beforeunload` listener, a browser API, a third-party widget. Always clean up.

| Do not use an effect to | Do this |
| --- | --- |
| Calculate a value from props or state | Calculate it during render |
| React to a click or submit | Put it in the event handler |
| Reset state when a prop changes | Pass a `key` |
| Copy props into state | Use the prop |
| Fetch data | Server Component, or TanStack Query on the client |
| Update one state after another | Update both in the same handler or reducer |

### `useState` and `useReducer`

- Store the smallest state possible and derive the rest.
- Use a functional update when the next value depends on the previous one.
- Use `useReducer` for linked state. Grid edits live in one reducer, with pure functions that have unit tests.
- Keep state as close as possible to where it is used.

### `useMemo` and `useCallback`

Use them for a measured cost, or when a library needs a stable reference, such as TanStack Table `columns` and `data`. Not by default.

### `useRef`

For DOM nodes and values that do not affect the output. If changing it should update the screen, it is state.

### Custom hooks

One purpose, a `use` name, and shared stateful logic. If it calls no hooks, it is a plain function.

## Components

- One responsibility each. Pass only the props needed.
- Never define a component inside another component.
- Use stable IDs as list keys, never the index.
- Use an Error Boundary and Suspense for error and loading states.
- Handle loading, empty, error and success for every data view.
- Use semantic HTML, labels, visible focus and full keyboard support.

## Client data

TanStack Query owns server data in the browser. Do not copy query results into state. Poll with `refetchInterval`, not a timer in an effect. The 15-second stock check must never replace an edited cell.

## Enforcement

The recommended rules of `eslint-plugin-react-hooks` run as errors. If TanStack Table or Virtual triggers `react-hooks/incompatible-library`, keep that call inside the grid component and give the disable line a reason. No other hooks rule may be disabled.
