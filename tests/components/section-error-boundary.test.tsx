import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SectionErrorBoundary } from '@/components/feedback';

let crash = true;
function FlakyMap() {
  if (crash) throw new TypeError("Cannot read properties of null (reading 'point')");
  return <p>Bản đồ 3D</p>;
}

function Page() {
  const [count, setCount] = useState(0);
  return (
    <div>
      <button type="button" onClick={() => setCount((c) => c + 1)}>
        Đã bấm {count}
      </button>
      <SectionErrorBoundary title="Không hiển thị được mô hình 3D">
        <FlakyMap />
      </SectionErrorBoundary>
    </div>
  );
}

afterEach(() => {
  crash = true;
  vi.restoreAllMocks();
});

describe('SectionErrorBoundary', () => {
  it('keeps a crash inside its section; the rest of the page stays usable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<Page />);

    expect(screen.getByRole('alert')).toHaveTextContent('Không hiển thị được mô hình 3D');
    await user.click(screen.getByRole('button', { name: 'Đã bấm 0' }));
    expect(screen.getByRole('button', { name: 'Đã bấm 1' })).toBeInTheDocument();
  });

  it('"Thử lại" mounts the section again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<Page />);

    crash = false;
    await user.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(screen.getByText('Bản đồ 3D')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
