import React from 'react';
export default function Link({ href, children, prefetch: _prefetch, ...props }: React.PropsWithChildren<React.AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean }>) {
  return <a href={href} {...props}>{children}</a>;
}
