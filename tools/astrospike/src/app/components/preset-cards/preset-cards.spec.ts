import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CUSTOM_PRESET_LIMIT } from '../../constants/custom-preset.constants';
import { SPIKE_PRESETS, SPIKE_PRESET_ORDER } from '../../constants/spike-presets.constants';
import { CustomPreset } from '../../models/custom-preset.model';
import { SpikePresetId } from '../../models/spike-preset.model';
import { defaultLook } from '../../utils/editor-look.util';
import { PresetCards } from './preset-cards';

describe('PresetCards', () => {
  let fixture: ComponentFixture<PresetCards>;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [PresetCards] });
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(PresetCards);
    fixture.componentRef.setInput('activeId', 'classic');
    fixture.detectChanges();
  });

  /** The trigger row naming the active preset. */
  function trigger(): HTMLButtonElement {
    const button: HTMLButtonElement | null =
      fixture.nativeElement.querySelector('button.preset-trigger');
    if (button === null) {
      throw new Error('preset trigger not rendered');
    }
    return button;
  }

  /** Opens the menu and returns its options. */
  function options(): HTMLButtonElement[] {
    if (fixture.nativeElement.querySelector('.preset-menu') === null) {
      trigger().click();
      fixture.detectChanges();
    }
    return Array.from(fixture.nativeElement.querySelectorAll('button[role="option"]'));
  }

  function cardFor(id: SpikePresetId): HTMLButtonElement {
    const label = SPIKE_PRESETS[id].label;
    const match = options().find((option) => option.textContent?.includes(label));
    if (match === undefined) {
      throw new Error(`option for preset "${id}" not rendered`);
    }
    return match;
  }

  it('should name the active preset on a collapsed trigger', () => {
    // Closed by default: the choice is made once, while the sliders below it are
    // worked constantly, so it does not get to own the space permanently.
    expect(fixture.nativeElement.querySelector('.preset-menu')).toBeNull();
    expect(trigger().textContent).toContain('Classic');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('should offer one option per preset once expanded', () => {
    const list: HTMLElement | null = fixture.nativeElement.querySelector('[role="listbox"]');
    expect(options().length).toBe(SPIKE_PRESET_ORDER.length);
    expect(list ?? fixture.nativeElement.querySelector('[role="listbox"]')).toBeTruthy();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
  });

  it('should collapse the menu again after a pick', () => {
    cardFor('jwst').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.preset-menu')).toBeNull();
  });

  it('should show each preset name and description once expanded', () => {
    // Collapsed, only the active preset is described — that is the point of the
    // dropdown — so the menu has to be opened before naming them all.
    options();
    const text: string = fixture.nativeElement.textContent;
    for (const id of SPIKE_PRESET_ORDER) {
      expect(text).toContain(SPIKE_PRESETS[id].label);
      expect(text).toContain(SPIKE_PRESETS[id].description);
    }
  });

  it('should hint the arm count through the glyph', () => {
    // The glyph has as many points as the preset has arms, so it states the
    // preset rather than decorating it.
    const paths = (id: SpikePresetId): string =>
      cardFor(id).querySelector('path')?.getAttribute('d') ?? '';
    expect(paths('classic')).not.toBe(paths('jwst'));
    expect(paths('classic')).toBe(paths('subtle'));
  });

  it('should mark only the active preset as checked', () => {
    expect(cardFor('classic').getAttribute('aria-selected')).toBe('true');
    expect(cardFor('subtle').getAttribute('aria-selected')).toBe('false');
    expect(cardFor('jwst').getAttribute('aria-selected')).toBe('false');
  });

  it('should move the checked state when the active preset changes', () => {
    fixture.componentRef.setInput('activeId', 'jwst');
    fixture.detectChanges();

    expect(cardFor('jwst').getAttribute('aria-selected')).toBe('true');
    expect(cardFor('classic').getAttribute('aria-selected')).toBe('false');
  });

  it('should emit the preset id when a card is clicked', () => {
    const selected: SpikePresetId[] = [];
    fixture.componentInstance.presetSelected.subscribe((id) => selected.push(id));

    cardFor('jwst').click();
    cardFor('subtle').click();

    expect(selected).toEqual(['jwst', 'subtle']);
  });

  // ==================== Saved looks and the card footer ====================

  /** Builds a saved look on a built-in preset. */
  function makeCustom(id: string, name: string, presetId: SpikePresetId = 'jwst'): CustomPreset {
    return {
      id,
      name,
      look: {
        ...defaultLook(),
        presetId,
        spikeCount: SPIKE_PRESETS[presetId].spikeCount,
        customPresetId: id,
      },
    };
  }

  /** Sets inputs and re-renders. */
  function setInputs(inputs: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  /** Opens the menu when it is closed. */
  function openMenu(): void {
    if (fixture.nativeElement.querySelector('.preset-menu') === null) {
      trigger().click();
      fixture.detectChanges();
    }
  }

  /** The rows of the saved looks in the open menu. */
  function customRows(): HTMLLIElement[] {
    openMenu();
    return Array.from(fixture.nativeElement.querySelectorAll('.preset-custom-row'));
  }

  /** The pick button of the saved look with this name. */
  function customOption(name: string): HTMLButtonElement {
    const row = customRows().find((candidate) => candidate.textContent?.includes(name));
    const button = row?.querySelector<HTMLButtonElement>('button.preset-option');
    if (button === null || button === undefined) {
      throw new Error(`saved look "${name}" not listed`);
    }
    return button;
  }

  /** The delete button of the saved look with this name. */
  function deleteButton(name: string): HTMLButtonElement {
    const row = customRows().find((candidate) => candidate.textContent?.includes(name));
    const button = row?.querySelector<HTMLButtonElement>('button.preset-delete');
    if (button === null || button === undefined) {
      throw new Error(`delete for "${name}" not rendered`);
    }
    return button;
  }

  /** The card footer, or null when the card has none. */
  function footer(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.preset-footer');
  }

  /** Visible labels of the footer's buttons. */
  function footerLabels(): string[] {
    return Array.from(footer()?.querySelectorAll('button') ?? []).map(
      (button) => button.textContent?.trim() ?? '',
    );
  }

  /** The footer button whose label is exactly this text. */
  function footerButton(label: string): HTMLButtonElement {
    const match = Array.from(footer()?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === label,
    );
    if (match === undefined) {
      throw new Error(`footer button "${label}" not rendered`);
    }
    return match;
  }

  /** The name field, or null while it is not showing. */
  function nameField(): HTMLInputElement | null {
    return fixture.nativeElement.querySelector('input[aria-label="Preset name"]');
  }

  /** Types into the name field as the user would. */
  function typeName(value: string): void {
    const field = nameField();
    if (field === null) {
      throw new Error('name field not rendered');
    }
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  /** Presses a key in the name field. */
  function pressInName(key: string): void {
    nameField()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }

  /** The hint under the name field, or '' when none shows. */
  function saveHint(): string {
    return (
      fixture.nativeElement.querySelector('.preset-save-hint')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    );
  }

  describe('saved looks in the menu', () => {
    it('should not show the saved-looks group when there are none', () => {
      openMenu();
      expect(fixture.nativeElement.textContent).not.toContain('Your presets');
    });

    it('should list each saved look after the built-ins with what it is built on', () => {
      setInputs({ customPresets: [makeCustom('a', 'Soft'), makeCustom('b', 'Crisp', 'subtle')] });

      const rows = customRows();

      expect(fixture.nativeElement.textContent).toContain('Your presets');
      expect(rows.length).toBe(2);
      expect(rows[0].textContent).toContain('Soft');
      expect(rows[0].textContent).toContain('Saved look · built on JWST');
      expect(rows[1].textContent).toContain('Saved look · built on Subtle');
    });

    it('should emit the saved look that is picked and close the menu', () => {
      const soft = makeCustom('a', 'Soft');
      setInputs({ customPresets: [soft] });
      const picked: CustomPreset[] = [];
      fixture.componentInstance.customPresetSelected.subscribe((preset) => picked.push(preset));

      customOption('Soft').click();
      fixture.detectChanges();

      expect(picked).toEqual([soft]);
      expect(fixture.nativeElement.querySelector('.preset-menu')).toBeNull();
    });

    it('should name the active saved look on the trigger and mark it in the menu', () => {
      setInputs({ customPresets: [makeCustom('a', 'Soft')], activeCustomId: 'a' });

      expect(trigger().textContent).toContain('Soft');
      expect(customOption('Soft').getAttribute('aria-current')).toBe('true');
      // A saved look is active, so no built-in claims the check.
      expect(cardFor('classic').getAttribute('aria-selected')).toBe('false');
    });

    it('should delete a saved look only on the second click', () => {
      setInputs({ customPresets: [makeCustom('a', 'Soft')] });
      const deleted: string[] = [];
      fixture.componentInstance.customPresetDeleted.subscribe((id) => deleted.push(id));

      deleteButton('Soft').click();
      fixture.detectChanges();

      expect(deleted).toEqual([]);
      expect(deleteButton('Soft').getAttribute('aria-label')).toBe('Confirm deleting preset Soft');
      expect(deleteButton('Soft').textContent).toContain('Delete?');

      deleteButton('Soft').click();
      fixture.detectChanges();

      expect(deleted).toEqual(['a']);
    });

    it('should disarm a pending delete when the menu is closed', () => {
      setInputs({ customPresets: [makeCustom('a', 'Soft')] });
      const deleted: string[] = [];
      fixture.componentInstance.customPresetDeleted.subscribe((id) => deleted.push(id));
      deleteButton('Soft').click();
      fixture.detectChanges();

      trigger().click(); // close
      fixture.detectChanges();
      deleteButton('Soft').click(); // reopens, then a first click again
      fixture.detectChanges();

      expect(deleted).toEqual([]);
    });

    it('should no longer offer a save row inside the menu', () => {
      setInputs({ isEdited: true, customPresets: [makeCustom('a', 'Soft')] });
      openMenu();

      const menu: HTMLElement | null = fixture.nativeElement.querySelector('.preset-menu');
      expect(menu?.textContent).not.toContain('Save current look as a preset');
      expect(menu?.querySelector('input')).toBeNull();
    });
  });

  describe('Edited tag', () => {
    it('should show only while the look is edited', () => {
      expect(trigger().textContent).not.toContain('Edited');

      setInputs({ isEdited: true });
      expect(trigger().textContent).toContain('Edited');

      setInputs({ isEdited: false });
      expect(trigger().textContent).not.toContain('Edited');
    });
  });

  describe('card footer', () => {
    it('should have no footer while the look is unedited', () => {
      setInputs({ customPresets: [makeCustom('a', 'Soft')], activeCustomId: 'a' });

      expect(footer()).toBeNull();
    });

    it('should offer to save an edited built-in as a new look', () => {
      setInputs({ isEdited: true });

      expect(footerLabels()).toEqual(['Save as new look']);
    });

    it('should offer Save as new and Update for an edited saved look', () => {
      setInputs({ customPresets: [makeCustom('a', 'Soft')], activeCustomId: 'a', isEdited: true });

      expect(footerLabels()).toEqual(['Save as new', 'Update']);
      expect(footerButton('Update').getAttribute('aria-label')).toBe('Update preset Soft');
    });

    it('should emit the saved look to update', () => {
      setInputs({ customPresets: [makeCustom('a', 'Soft')], activeCustomId: 'a', isEdited: true });
      const updated: string[] = [];
      fixture.componentInstance.customPresetUpdated.subscribe((id) => updated.push(id));

      footerButton('Update').click();

      expect(updated).toEqual(['a']);
    });

    it('should hide the footer while the menu is open', () => {
      setInputs({ isEdited: true });

      openMenu();
      expect(footer()).toBeNull();

      trigger().click();
      fixture.detectChanges();
      expect(footer()).not.toBeNull();
    });

    describe('naming a new look', () => {
      it('should start empty for an edited built-in', () => {
        setInputs({ isEdited: true });

        footerButton('Save as new look').click();
        fixture.detectChanges();

        expect(nameField()?.value).toBe('');
        expect(footerLabels()).toEqual(['Cancel', 'Save']);
      });

      it('should suggest the next free copy name for an edited saved look', () => {
        setInputs({
          customPresets: [makeCustom('a', 'Soft'), makeCustom('b', 'Soft 2')],
          activeCustomId: 'a',
          isEdited: true,
        });

        footerButton('Save as new').click();
        fixture.detectChanges();

        expect(nameField()?.value).toBe('Soft 3');
      });

      it('should suggest "<name> 2" for the first copy of a saved look', () => {
        setInputs({ customPresets: [makeCustom('a', 'Soft')], activeCustomId: 'a', isEdited: true });

        footerButton('Save as new').click();
        fixture.detectChanges();

        expect(nameField()?.value).toBe('Soft 2');
      });

      it('should put the cursor in the name field', () => {
        setInputs({ isEdited: true });

        footerButton('Save as new look').click();
        fixture.detectChanges();

        expect(document.activeElement).toBe(nameField());
      });

      it('should emit the trimmed name on Enter and return to the save actions', () => {
        setInputs({ isEdited: true });
        const saved: string[] = [];
        fixture.componentInstance.customPresetSaved.subscribe((name) => saved.push(name));
        footerButton('Save as new look').click();
        fixture.detectChanges();

        typeName('   Orion   wide  ');
        pressInName('Enter');

        expect(saved).toEqual(['Orion wide']);
        expect(nameField()).toBeNull();
      });

      it('should emit the name from the Save button too', () => {
        setInputs({ isEdited: true });
        const saved: string[] = [];
        fixture.componentInstance.customPresetSaved.subscribe((name) => saved.push(name));
        footerButton('Save as new look').click();
        fixture.detectChanges();
        typeName('Orion');

        footerButton('Save').click();
        fixture.detectChanges();

        expect(saved).toEqual(['Orion']);
      });

      it('should cancel on Escape without saving', () => {
        setInputs({ isEdited: true });
        const saved: string[] = [];
        fixture.componentInstance.customPresetSaved.subscribe((name) => saved.push(name));
        footerButton('Save as new look').click();
        fixture.detectChanges();
        typeName('Orion');

        pressInName('Escape');

        expect(saved).toEqual([]);
        expect(nameField()).toBeNull();
        expect(footerLabels()).toEqual(['Save as new look']);
      });

      it('should cancel from the Cancel button without saving', () => {
        setInputs({ isEdited: true });
        const saved: string[] = [];
        fixture.componentInstance.customPresetSaved.subscribe((name) => saved.push(name));
        footerButton('Save as new look').click();
        fixture.detectChanges();
        typeName('Orion');

        footerButton('Cancel').click();
        fixture.detectChanges();

        expect(saved).toEqual([]);
        expect(nameField()).toBeNull();
      });

      it('should not save a blank name', () => {
        setInputs({ isEdited: true });
        const saved: string[] = [];
        fixture.componentInstance.customPresetSaved.subscribe((name) => saved.push(name));
        footerButton('Save as new look').click();
        fixture.detectChanges();

        typeName('    ');
        expect(footerButton('Save').disabled).toBeTrue();

        pressInName('Enter');
        expect(saved).toEqual([]);
        expect(nameField()).not.toBeNull();
      });

      it('should warn that saving replaces a look with the same name', () => {
        setInputs({ customPresets: [makeCustom('a', 'Soft')], isEdited: true });
        footerButton('Save as new look').click();
        fixture.detectChanges();

        typeName('SOFT');

        expect(saveHint()).toBe('Saving replaces your preset "Soft".');
        expect(footerButton('Save').disabled).toBeFalse();
      });

      it(`should only allow replacing an existing look once ${CUSTOM_PRESET_LIMIT} are saved`, () => {
        const full = Array.from({ length: CUSTOM_PRESET_LIMIT }, (_unused, i) =>
          makeCustom(`p${i}`, `Look ${i}`),
        );
        setInputs({ customPresets: full, isEdited: true });
        footerButton('Save as new look').click();
        fixture.detectChanges();

        typeName('Brand new');
        expect(footerButton('Save').disabled).toBeTrue();
        expect(saveHint()).toBe(
          `You have ${CUSTOM_PRESET_LIMIT} presets, which is the most you can keep. Delete one, or type an existing name to replace it.`,
        );

        typeName('look 3');
        expect(footerButton('Save').disabled).toBeFalse();
        expect(saveHint()).toBe('Saving replaces your preset "Look 3".');
      });

      it('should show no hint for a new name while there is room', () => {
        setInputs({ customPresets: [makeCustom('a', 'Soft')], isEdited: true });
        footerButton('Save as new look').click();
        fixture.detectChanges();

        typeName('Orion');

        expect(saveHint()).toBe('');
      });
    });
  });
});
