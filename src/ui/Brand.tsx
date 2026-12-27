export default function Brand() {
  return (
    <span className="brand-lockup">
      <img src={chrome.runtime.getURL('icons/icon-32.png')} alt="" width={26} height={26} />
      <span>AutoApplyAgent</span>
    </span>
  );
}
