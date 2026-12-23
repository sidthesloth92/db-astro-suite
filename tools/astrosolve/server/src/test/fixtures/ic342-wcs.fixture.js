/**
 * A real plate solution, recorded from solve-field (astrometry.net 0.93) for
 * a 1440 x 1802 px picture of IC 342 (field centre RA 56.669, Dec +68.128,
 * 2.76 arcsec per pixel, TAN projection with second order SIP distortion).
 *
 * The header is public sky geometry. It is kept card by card for readable
 * diffs; `IC342_WCS_HEADER` rebuilds the exact text the solver returned:
 * 80-character cards with no separator, padded to a whole FITS block.
 */

/** Length of one FITS header card. */
const CARD_LENGTH = 80;

/** Length of one FITS block; a header is padded with blanks to a whole number of them. */
const BLOCK_LENGTH = 2880;

/** The header cards, without their trailing blanks. */
const IC342_WCS_CARDS = Object.freeze([
  "SIMPLE  =                    T / Standard FITS file",
  "BITPIX  =                    8 / ASCII or bytes array",
  "NAXIS   =                    0 / Minimal header",
  "EXTEND  =                    T / There may be FITS ext",
  "WCSAXES =                    2 / no comment",
  "CTYPE1  = 'RA---TAN-SIP' / TAN (gnomic) projection + SIP distortions",
  "CTYPE2  = 'DEC--TAN-SIP' / TAN (gnomic) projection + SIP distortions",
  "EQUINOX =               2000.0 / Equatorial coordinates definition (yr)",
  "LONPOLE =                180.0 / no comment",
  "LATPOLE =                  0.0 / no comment",
  "CRVAL1  =        57.5975950415 / RA  of reference point",
  "CRVAL2  =        68.1247277422 / DEC of reference point",
  "CRPIX1  =         766.96988678 / X reference pixel",
  "CRPIX2  =        452.579349518 / Y reference pixel",
  "CUNIT1  = 'deg     ' / X pixel scale units",
  "CUNIT2  = 'deg     ' / Y pixel scale units",
  "CD1_1   =    9.07859234108E-05 / Transformation matrix",
  "CD1_2   =   -0.000760801321202 / no comment",
  "CD2_1   =    0.000760850720072 / no comment",
  "CD2_2   =    9.08538925647E-05 / no comment",
  "IMAGEW  =                 1440 / Image width,  in pixels.",
  "IMAGEH  =                 1802 / Image height, in pixels.",
  "A_ORDER =                    2 / Polynomial order, axis 1",
  "A_0_0   =                    0 / no comment",
  "A_0_1   =                    0 / no comment",
  "A_0_2   =   -1.31184078664E-07 / no comment",
  "A_1_0   =                    0 / no comment",
  "A_1_1   =    2.91507095704E-07 / no comment",
  "A_2_0   =   -1.92539061851E-07 / no comment",
  "B_ORDER =                    2 / Polynomial order, axis 2",
  "B_0_0   =                    0 / no comment",
  "B_0_1   =                    0 / no comment",
  "B_0_2   =     1.8993772017E-07 / no comment",
  "B_1_0   =                    0 / no comment",
  "B_1_1   =   -3.20382836414E-07 / no comment",
  "B_2_0   =    1.18306382892E-07 / no comment",
  "AP_ORDER=                    2 / Inv polynomial order, axis 1",
  "AP_0_0  =    3.93732482431E-05 / no comment",
  "AP_0_1  =   -3.44355619304E-08 / no comment",
  "AP_0_2  =    1.31052724371E-07 / no comment",
  "AP_1_0  =    4.71749139753E-08 / no comment",
  "AP_1_1  =   -2.91233156856E-07 / no comment",
  "AP_2_0  =     1.9239245006E-07 / no comment",
  "BP_ORDER=                    2 / Inv polynomial order, axis 2",
  "BP_0_0  =   -4.16534914956E-05 / no comment",
  "BP_0_1  =    2.82439190477E-08 / no comment",
  "BP_0_2  =   -1.89769752445E-07 / no comment",
  "BP_1_0  =   -4.24234722178E-08 / no comment",
  "BP_1_1  =    3.20081522242E-07 / no comment",
  "BP_2_0  =   -1.18169854449E-07 / no comment",
  "HISTORY Created by the Astrometry.net suite.",
  "HISTORY For more details, see http://astrometry.net.",
  "HISTORY Git URL https://github.com/dstndstn/astrometry.net",
  "HISTORY Git revision 0.93",
  "HISTORY Git date Mon_Dec_19_16:41:15_2022_-0500",
  "HISTORY This is a WCS header was created by Astrometry.net.",
  "DATE    = '2026-11-22T21:22:35' / Date this file was created.",
  "COMMENT -- onefield solver parameters: --",
  "COMMENT Index(0): /usr/src/app/data/astrometry/index-4219.fits",
  "COMMENT Index(1): /usr/src/app/data/astrometry/index-4218.fits",
  "COMMENT Index(2): /usr/src/app/data/astrometry/index-4217.fits",
  "COMMENT Index(3): /usr/src/app/data/astrometry/index-4216.fits",
  "COMMENT Index(4): /usr/src/app/data/astrometry/index-4215.fits",
  "COMMENT Index(5): /usr/src/app/data/astrometry/index-4214.fits",
  "COMMENT Index(6): /usr/src/app/data/astrometry/index-4213.fits",
  "COMMENT Index(7): /usr/src/app/data/astrometry/index-4212.fits",
  "COMMENT Index(8): /usr/src/app/data/astrometry/index-4211.fits",
  "COMMENT Index(9): /usr/src/app/data/astrometry/index-4210.fits",
  "COMMENT Index(10): /usr/src/app/data/astrometry/index-4209.fits",
  "COMMENT Index(11): /usr/src/app/data/astrometry/index-4208.fits",
  "COMMENT Index(12): /usr/src/app/data/astrometry/index-4207-11.fits",
  "COMMENT Index(13): /usr/src/app/data/astrometry/index-4207-10.fits",
  "COMMENT Index(14): /usr/src/app/data/astrometry/index-4207-09.fits",
  "COMMENT Index(15): /usr/src/app/data/astrometry/index-4207-08.fits",
  "COMMENT Index(16): /usr/src/app/data/astrometry/index-4207-07.fits",
  "COMMENT Index(17): /usr/src/app/data/astrometry/index-4207-06.fits",
  "COMMENT Index(18): /usr/src/app/data/astrometry/index-4207-05.fits",
  "COMMENT Index(19): /usr/src/app/data/astrometry/index-4207-04.fits",
  "COMMENT Index(20): /usr/src/app/data/astrometry/index-4207-03.fits",
  "COMMENT Index(21): /usr/src/app/data/astrometry/index-4207-02.fits",
  "COMMENT Index(22): /usr/src/app/data/astrometry/index-4207-01.fits",
  "COMMENT Index(23): /usr/src/app/data/astrometry/index-4207-00.fits",
  "COMMENT Index(24): /usr/src/app/data/astrometry/index-4206-11.fits",
  "COMMENT Index(25): /usr/src/app/data/astrometry/index-4206-10.fits",
  "COMMENT Index(26): /usr/src/app/data/astrometry/index-4206-09.fits",
  "COMMENT Index(27): /usr/src/app/data/astrometry/index-4206-08.fits",
  "COMMENT Index(28): /usr/src/app/data/astrometry/index-4206-07.fits",
  "COMMENT Index(29): /usr/src/app/data/astrometry/index-4206-06.fits",
  "COMMENT Index(30): /usr/src/app/data/astrometry/index-4206-05.fits",
  "COMMENT Index(31): /usr/src/app/data/astrometry/index-4206-04.fits",
  "COMMENT Index(32): /usr/src/app/data/astrometry/index-4206-03.fits",
  "COMMENT Index(33): /usr/src/app/data/astrometry/index-4206-02.fits",
  "COMMENT Index(34): /usr/src/app/data/astrometry/index-4206-01.fits",
  "COMMENT Index(35): /usr/src/app/data/astrometry/index-4206-00.fits",
  "COMMENT Index(36): /usr/src/app/data/astrometry/index-4119.fits",
  "COMMENT Index(37): /usr/src/app/data/astrometry/index-4118.fits",
  "COMMENT Index(38): /usr/src/app/data/astrometry/index-4117.fits",
  "COMMENT Index(39): /usr/src/app/data/astrometry/index-4116.fits",
  "COMMENT Index(40): /usr/src/app/data/astrometry/index-4115.fits",
  "COMMENT Index(41): /usr/src/app/data/astrometry/index-4114.fits",
  "COMMENT Index(42): /usr/src/app/data/astrometry/index-4113.fits",
  "COMMENT Index(43): /usr/src/app/data/astrometry/index-4112.fits",
  "COMMENT Index(44): /usr/src/app/data/astrometry/index-4111.fits",
  "COMMENT Index(45): /usr/src/app/data/astrometry/index-4110.fits",
  "COMMENT Index(46): /usr/src/app/data/astrometry/index-4109.fits",
  "COMMENT Index(47): /usr/src/app/data/astrometry/index-4108.fits",
  "COMMENT Index(48): /usr/src/app/data/astrometry/index-4107.fits",
  "COMMENT Field name:",
  "COMMENT   /usr/src/app/data/uploads/6c15852b-39c3-4418-b031-efbbfc52",
  "COMMENT   409b.axy",
  "COMMENT Field scale lower: 0.25 arcsec/pixel",
  "COMMENT Field scale upper: 85 arcsec/pixel",
  "COMMENT X col name: X",
  "COMMENT Y col name: Y",
  "COMMENT Start obj: 0",
  "COMMENT End obj: 20",
  "COMMENT Solved_in: (null)",
  "COMMENT Solved_out:",
  "COMMENT   /usr/src/app/data/uploads/6c15852b-39c3-4418-b031-efbbfc52",
  "COMMENT   409b.solved",
  "COMMENT Parity: 2",
  "COMMENT Codetol: 0.01",
  "COMMENT Verify pixels: 1 pix",
  "COMMENT Maxquads: 0",
  "COMMENT Maxmatches: 0",
  "COMMENT Cpu limit: 300.000000 s",
  "COMMENT Time limit: 0 s",
  "COMMENT Total time limit: 0 s",
  "COMMENT Total CPU limit: 0.000000 s",
  "COMMENT Tweak: yes",
  "COMMENT Tweak AB order: 2",
  "COMMENT Tweak ABP order: 2",
  "COMMENT --",
  "COMMENT -- properties of the matching quad: --",
  "COMMENT index id: 4109",
  "COMMENT index healpix: -1",
  "COMMENT index hpnside: 0",
  "COMMENT log odds: 211.939",
  "COMMENT odds: 1.10616e+92",
  "COMMENT quadno: 536646",
  "COMMENT stars: 642337,642571,642333,642573",
  "COMMENT field: 0,9,5,2",
  "COMMENT code error: 0.000829273",
  "COMMENT nmatch: 26",
  "COMMENT nconflict: 0",
  "COMMENT nfield: 1000",
  "COMMENT nindex: 26",
  "COMMENT scale: 2.75842 arcsec/pix",
  "COMMENT parity: 1",
  "COMMENT quads tried: 3856",
  "COMMENT quads matched: 69581",
  "COMMENT quads verified: 69476",
  "COMMENT objs tried: 10",
  "COMMENT cpu time: 1.62595",
  "COMMENT --",
  "END",
]);

/**
 * Pads the cards to 80 characters, joins them and pads the result to a whole
 * FITS block, as solve-field writes a `.wcs` file.
 *
 * @param {ReadonlyArray<string>} cards
 * @returns {string}
 */
function toHeaderText(cards) {
  const text = cards.map((card) => card.padEnd(CARD_LENGTH)).join("");
  return text.padEnd(Math.ceil(text.length / BLOCK_LENGTH) * BLOCK_LENGTH);
}

/** The WCS header text of the IC 342 solve, exactly as `metadata.wcs` carries it. */
export const IC342_WCS_HEADER = toHeaderText(IC342_WCS_CARDS);

/** Width of the solved IC 342 picture in pixels. */
export const IC342_IMAGE_WIDTH = 1440;

/** Height of the solved IC 342 picture in pixels. */
export const IC342_IMAGE_HEIGHT = 1802;
