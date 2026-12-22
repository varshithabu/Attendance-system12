document.addEventListener('DOMContentLoaded', () => {
  // Show / hide password toggle
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-password');
      const input = document.getElementById(targetId);
      if (!input) return;
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      btn.textContent = isHidden ? 'Hide' : 'Show';
    });
  });

  // Login role selector tabs
  const roleInput = document.getElementById('role-input');
  const roleTabs = document.querySelectorAll('[data-role-tab]');
  if (roleInput && roleTabs.length > 0) {
    roleTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const chosen = tab.getAttribute('data-role-tab');
        roleInput.value = chosen;
        roleTabs.forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
      });
    });
  }

  // Demo credential autofill buttons
  document.querySelectorAll('[data-demo-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const role = btn.getAttribute('data-demo-role');
      const email = btn.getAttribute('data-demo-email');
      const password = btn.getAttribute('data-demo-password');
      const idInput = document.getElementById('identifier');
      const pwInput = document.getElementById('password');
      if (idInput) idInput.value = email;
      if (pwInput) pwInput.value = password;
      if (roleInput) roleInput.value = role;
      roleTabs.forEach((t) => {
        t.classList.toggle('active', t.getAttribute('data-role-tab') === role);
      });
    });
  });

  // Confirmation prompt before destructive form submissions
  document.querySelectorAll('form[data-confirm]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      const msg = form.getAttribute('data-confirm') || 'Are you sure you want to continue?';
      if (!window.confirm(msg)) {
        e.preventDefault();
      }
    });
  });

  // Attendance marking helpers
  const attTable = document.getElementById('attendance-marking-table');
  if (attTable) {
    const totalEl = document.getElementById('att-total-count');
    const presentEl = document.getElementById('att-present-count');
    const absentEl = document.getElementById('att-absent-count');

    const updateCounters = () => {
      const rows = attTable.querySelectorAll('tbody tr[data-student-row]');
      let present = 0;
      let absent = 0;
      rows.forEach((row) => {
        const checked = row.querySelector('input[type="radio"]:checked');
        if (checked && checked.value === 'Absent') {
          absent += 1;
          row.classList.add('row-absent');
        } else {
          present += 1;
          row.classList.remove('row-absent');
        }
      });
      if (totalEl) totalEl.textContent = String(rows.length);
      if (presentEl) presentEl.textContent = String(present);
      if (absentEl) absentEl.textContent = String(absent);
    };

    const markAll = (status) => {
      attTable
        .querySelectorAll(`input[type="radio"][value="${status}"]`)
        .forEach((radio) => {
          radio.checked = true;
        });
      updateCounters();
    };

    document.getElementById('btn-mark-all-present')?.addEventListener('click', () => markAll('Present'));
    document.getElementById('btn-mark-all-absent')?.addEventListener('click', () => markAll('Absent'));
    document.getElementById('btn-reset-attendance')?.addEventListener('click', () => {
      markAll('Present');
      attTable.querySelectorAll('input.remarks-input').forEach((inp) => {
        inp.value = '';
      });
    });

    attTable.addEventListener('change', (e) => {
      if (e.target && e.target.type === 'radio') {
        updateCounters();
      }
    });

    updateCounters();
  }

  // Dynamic Dependent Dropdown Cascade (SQLite via Flask JSON API)
  const cascade = document.querySelector('[data-dynamic-cascade]');
  if (cascade) {
    const aySel = cascade.querySelector('[name="academic_year"]');
    const deptSel = cascade.querySelector('[name="department"]');
    const yosSel = cascade.querySelector('[name="year_of_study"]');
    const semSel = cascade.querySelector('[name="semester"]');
    const secSel = cascade.querySelector('[name="section"]');
    const subSel = cascade.querySelector('[name="subject_id"]');
    const ctSel = cascade.querySelector('[name="class_type"]');
    const periodSel = cascade.querySelector('[name="period"]');
    const startInput = cascade.querySelector('[name="start_time"]');
    const endInput = cascade.querySelector('[name="end_time"]');
    const allowAllSubjects = cascade.getAttribute('data-allow-all-subjects') === '1';

    let periodsCache = [];

    const setOptions = (selectEl, items, getValue, getLabel, preferred, emptyLabel) => {
      if (!selectEl) return '';
      while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
      if (!items || items.length === 0) {
        if (emptyLabel !== undefined) {
          const opt = document.createElement('option');
          opt.value = '';
          opt.textContent = emptyLabel;
          selectEl.appendChild(opt);
        }
        return '';
      }
      let chosen = '';
      items.forEach((item) => {
        const val = String(getValue(item));
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = String(getLabel(item));
        if (preferred && String(preferred) === val) {
          opt.selected = true;
          chosen = val;
        }
        selectEl.appendChild(opt);
      });
      if (!chosen && selectEl.options.length > 0) {
        selectEl.selectedIndex = 0;
        chosen = selectEl.value;
      }
      return chosen;
    };

    const fetchJson = async (url) => {
      const res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) return {};
      return res.json();
    };

    const loadSubjects = async (dept, sem, sec) => {
      if (!subSel) return;
      const params = new URLSearchParams();
      if (dept) params.set('department', dept);
      if (sem) params.set('semester', sem);
      if (sec) params.set('section', sec);
      if (allowAllSubjects) params.set('all', '1');
      const data = await fetchJson(`/api/dropdowns/subjects?${params.toString()}`);
      setOptions(
        subSel,
        data.subjects || [],
        (s) => s.id,
        (s) => `${s.code} — ${s.name}`,
        subSel.dataset.selected || subSel.value,
        'No subjects available'
      );
      subSel.dataset.selected = '';
    };

    const loadSections = async (dept, sem) => {
      if (!secSel) {
        await loadSubjects(dept, sem, '');
        return;
      }
      const params = new URLSearchParams();
      if (dept) params.set('department', dept);
      if (sem) params.set('semester', sem);
      const data = await fetchJson(`/api/dropdowns/sections?${params.toString()}`);
      const sec = setOptions(
        secSel,
        data.sections || [],
        (s) => s.name,
        (s) => `Section ${s.name}`,
        secSel.dataset.selected || secSel.value,
        'No sections available'
      );
      secSel.dataset.selected = '';
      await loadSubjects(dept, sem, sec);
    };

    const loadSemesters = async (dept, yos) => {
      if (!semSel) return;
      const params = new URLSearchParams();
      if (dept) params.set('department', dept);
      if (yos) params.set('yearOfStudy', yos);
      const data = await fetchJson(`/api/dropdowns/semesters?${params.toString()}`);
      const sem = setOptions(
        semSel,
        data.semesters || [],
        (s) => s.number,
        (s) => s.name,
        semSel.dataset.selected || semSel.value,
        'No semesters'
      );
      semSel.dataset.selected = '';
      await loadSections(dept, sem);
    };

    const loadYearsOfStudy = async (dept) => {
      if (!yosSel) {
        await loadSemesters(dept, '');
        return;
      }
      const params = new URLSearchParams();
      if (dept) params.set('department', dept);
      const data = await fetchJson(`/api/dropdowns/years-of-study?${params.toString()}`);
      const yos = setOptions(
        yosSel,
        data.yearsOfStudy || [],
        (y) => y.name,
        (y) => y.name,
        yosSel.dataset.selected || yosSel.value,
        'No years'
      );
      yosSel.dataset.selected = '';
      await loadSemesters(dept, yos);
    };

    const applyPeriodTimes = () => {
      if (!periodSel || !periodsCache.length) return;
      const pNum = Number(periodSel.value);
      const pObj = periodsCache.find((p) => Number(p.period) === pNum);
      if (pObj) {
        if (startInput && !startInput.dataset.locked) startInput.value = pObj.startTime;
        if (endInput && !endInput.dataset.locked) endInput.value = pObj.endTime;
      }
    };

    const initCascade = async () => {
      const [ayRes, deptRes, ctRes, pRes] = await Promise.all([
        aySel ? fetchJson('/api/dropdowns/academic-years') : Promise.resolve({}),
        deptSel ? fetchJson('/api/dropdowns/departments') : Promise.resolve({}),
        ctSel ? fetchJson('/api/dropdowns/class-types') : Promise.resolve({}),
        periodSel ? fetchJson('/api/dropdowns/periods') : Promise.resolve({}),
      ]);

      if (aySel) {
        setOptions(aySel, ayRes.academicYears || [], (y) => y.name, (y) => y.name, aySel.dataset.selected || '');
        aySel.dataset.selected = '';
      }
      if (ctSel) {
        setOptions(ctSel, ctRes.classTypes || [], (c) => c.name, (c) => c.name, ctSel.dataset.selected || '');
        ctSel.dataset.selected = '';
      }
      if (periodSel) {
        periodsCache = pRes.periods || [];
        setOptions(periodSel, periodsCache, (p) => p.period, (p) => p.label, periodSel.dataset.selected || '');
        periodSel.dataset.selected = '';
        if (startInput && startInput.value) startInput.dataset.locked = '1';
        if (endInput && endInput.value) endInput.dataset.locked = '1';
        applyPeriodTimes();
        if (startInput) delete startInput.dataset.locked;
        if (endInput) delete endInput.dataset.locked;
      }

      if (deptSel) {
        const dept = setOptions(
          deptSel,
          deptRes.departments || [],
          (d) => d.code,
          (d) => `${d.code} — ${d.name}`,
          deptSel.dataset.selected || '',
          'No departments assigned'
        );
        deptSel.dataset.selected = '';
        await loadYearsOfStudy(dept);
      }
    };

    deptSel?.addEventListener('change', () => loadYearsOfStudy(deptSel.value));
    yosSel?.addEventListener('change', () => loadSemesters(deptSel?.value || '', yosSel.value));
    semSel?.addEventListener('change', () => loadSections(deptSel?.value || '', semSel.value));
    secSel?.addEventListener('change', () => loadSubjects(deptSel?.value || '', semSel?.value || '', secSel.value));
    periodSel?.addEventListener('change', applyPeriodTimes);

    initCascade().catch(() => {});
  }
});
