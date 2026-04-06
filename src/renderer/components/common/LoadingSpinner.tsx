import React from 'react';

interface Props {
  size?: number;
  message?: string;
}

export function LoadingSpinner({ size = 32, message }: Props) {
  return (
    <div className="loading-spinner-container">
      <div
        className="loading-spinner"
        style={{ width: size, height: size, borderWidth: size / 8 }}
      />
      {message && <p className="loading-message">{message}</p>}
    </div>
  );
}
