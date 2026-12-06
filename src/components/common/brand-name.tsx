'use client';

import {useEffect, useState} from 'react';

export const DEFAULT_APP_NAME = 'OpenHealth Agent';

export default function BrandName({className}: {className?: string}) {
    const [suffix, setSuffix] = useState('');

    useEffect(() => {
        let active = true;
        fetch('/api/user/preferences')
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (active) setSuffix(String(data?.appName ?? ''));
            })
            .catch(() => undefined);
        return () => {
            active = false;
        };
    }, []);

    if (!suffix) return <span className={className}>{DEFAULT_APP_NAME}</span>;
    return (
        <span className={className}>
            {DEFAULT_APP_NAME} - <span className="text-red-500 font-semibold">{suffix}</span>
        </span>
    );
}
