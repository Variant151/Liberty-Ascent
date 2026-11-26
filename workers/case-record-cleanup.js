export default {
  async scheduled(_event, env) {
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare('DELETE FROM encrypted_case_records WHERE expires_at <= ?').bind(now).run();
  },
};
