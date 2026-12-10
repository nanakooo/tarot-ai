export function PageLoading({ label = '正在铺开牌桌…' }) {
  return <div className="page-loading"><span className="spinner" /><span>{label}</span></div>
}
