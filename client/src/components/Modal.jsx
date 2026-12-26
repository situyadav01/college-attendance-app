export default function Modal({ title, onClose, children }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="btn-outline" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}
