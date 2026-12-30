describe('buildDocumentFooterText', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each(['mineo.dk', 'minprocesrente.dk'])(
    'viser både udgivelsesversion og byggenummer efter %s',
    async (brand) => {
      vi.stubEnv('VITE_APP_RELEASE', '1.0.0');
      vi.stubEnv('VITE_APP_VERSION', '2026.12.2372.a1b2c3d');
      vi.resetModules();

      const { setDocumentBrand } = await import('../../../document/documentBrand');
      const { buildDocumentFooterText } = await import('../../../document/layout/documentFooterImage');
      setDocumentBrand(brand);

      expect(buildDocumentFooterText()).toBe(`${brand} // 1.0 (2026.12.2372.a1b2c3d)`);
    }
  );
});
