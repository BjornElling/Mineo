import React from 'react';
import { Box, type BoxProps } from '@mui/material';
import { mergeSx } from '../../utils/mergeSx';

export type ContentBoxProps = Omit<BoxProps, 'ref'>;

const ContentBox = React.memo(React.forwardRef<HTMLDivElement, ContentBoxProps>(
  ({ className, sx, children, ...props }, ref) => {
    const resolvedClassName = className
      ? className.includes('content-box') ? className : `content-box ${className}`
      : 'content-box';

    return (
      <Box
        ref={ref}
        className={resolvedClassName}
        sx={mergeSx({ position: 'relative' }, sx)}
        {...props}
      >
        {children}
      </Box>
    );
  }
));

ContentBox.displayName = 'ContentBox';

export default ContentBox;
