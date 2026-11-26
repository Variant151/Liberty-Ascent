export default {
  async scheduled(_event, env) {
    const now = Math.floor(Date.now() / 1000);
    await env.BETA_DB.prepare('DELETE FROM beta_encrypted_case_records WHERE expires_at <= ?').bind(now).run();
  },
};
