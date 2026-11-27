import wechatQr from './assets/donate/wechat-qr.jpg';

/**
 * Donation / sponsorship configuration.
 *
 * Fill in one or more of the fields below, then rebuild the game:
 *
 *   wechatQr / alipayQr : HTTPS URL or data URI of a payment QR image
 *   links               : external sponsorship pages (Afdian, Ko-fi, ...)
 *
 * The donation modal builds itself from this object. With no fields filled it
 * still opens and shows a friendly "coming soon" state instead of pretending
 * to accept money.
 */
export const DONATION = {
  wechatQr,
  alipayQr: '',
  links: [
    // { label: '爱发电', url: 'https://afdian.com/a/your-page' },
  ],
  intro: '如果 NOIR 8 给你带来过一点快乐，欢迎请作者喝一杯。赞助完全自愿，不会影响任何游戏功能。',
  pending: '赞赏方式正在准备中。感谢你愿意支持这个小小的球房，下一版会在这里放上作者的真实赞赏码。',
};

export const DONATION_METHODS = [
  { id: 'wechat', label: '微信赞赏', hint: '扫码请作者喝咖啡', image: DONATION.wechatQr },
  { id: 'alipay', label: '支付宝赞赏', hint: '扫码支持 NOIR 8', image: DONATION.alipayQr },
].filter((method) => Boolean(method.image));

export const DONATION_LINKS = (DONATION.links || []).filter((link) => {
  try {
    const url = new URL(link.url);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
});
