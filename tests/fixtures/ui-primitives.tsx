import { createElement, type HTMLAttributes, type JSX } from 'react'

type IconProps = HTMLAttributes<HTMLElement> & { readonly size?: number }

function icon(name: string, props: IconProps): JSX.Element {
  return createElement('span', { ...props, 'data-icon': name })
}

export function IconDataOutline16(props: IconProps): JSX.Element {
  return icon('data', props)
}

export function IconLoadingOutline16(props: IconProps): JSX.Element {
  return icon('loading', props)
}

export function IconRefreshOutline14(props: IconProps): JSX.Element {
  return icon('refresh', props)
}

export function IconWarningOutline16(props: IconProps): JSX.Element {
  return icon('warning', props)
}
