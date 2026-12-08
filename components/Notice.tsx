export default function Notice({ error, message }: { error?: string; message?: string }) {
  return (
    <>
      {error && <div className="alert error" role="alert">{error}</div>}
      {message && <div className="alert ok" role="status">{message}</div>}
    </>
  );
}
