const MAX_BUFFER_BYTES: usize = 4 * 1024 * 1024;

pub struct MjpegSplitter {
    buffer: Vec<u8>,
}

impl Default for MjpegSplitter {
    fn default() -> Self {
        Self::new()
    }
}

impl MjpegSplitter {
    pub fn new() -> Self {
        Self {
            buffer: Vec::with_capacity(64 * 1024),
        }
    }

    pub fn push(&mut self, chunk: &[u8]) -> Vec<Vec<u8>> {
        self.buffer.extend_from_slice(chunk);
        if self.buffer.len() > MAX_BUFFER_BYTES {
            let drain = self.buffer.len() - MAX_BUFFER_BYTES;
            self.buffer.drain(..drain);
        }

        let mut frames = Vec::new();
        loop {
            let Some(soi) = find_marker(&self.buffer, 0xFF, 0xD8, 0) else {
                if self.buffer.last().copied() == Some(0xFF) {
                    self.buffer.drain(..self.buffer.len() - 1);
                } else {
                    self.buffer.clear();
                }
                break;
            };
            if soi > 0 {
                self.buffer.drain(..soi);
            }
            let Some(eoi) = find_marker(&self.buffer, 0xFF, 0xD9, 2) else {
                break;
            };
            let end = eoi + 2;
            let frame = self.buffer[..end].to_vec();
            self.buffer.drain(..end);
            frames.push(frame);
        }
        frames
    }
}

fn find_marker(haystack: &[u8], first: u8, second: u8, from: usize) -> Option<usize> {
    if haystack.len() < from + 2 {
        return None;
    }
    let mut i = from;
    while i + 1 < haystack.len() {
        if haystack[i] == first && haystack[i + 1] == second {
            return Some(i);
        }
        i += 1;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_single_and_multiple_frames() {
        let mut splitter = MjpegSplitter::new();
        let f1 = vec![0xFF, 0xD8, 0x01, 0x02, 0xFF, 0xD9];
        let f2 = vec![0xFF, 0xD8, 0x03, 0x04, 0x05, 0xFF, 0xD9];
        let mut combined = vec![0x00, 0xAA];
        combined.extend_from_slice(&f1);
        combined.extend_from_slice(&f2);
        let out = splitter.push(&combined);
        assert_eq!(out, vec![f1, f2]);
    }

    #[test]
    fn splits_frames_across_chunk_and_marker_boundaries() {
        let mut splitter = MjpegSplitter::new();
        assert!(splitter.push(&[0x12, 0xFF]).is_empty());
        assert!(splitter.push(&[0xD8, 0x10, 0x20]).is_empty());
        assert!(splitter.push(&[0x30, 0xFF]).is_empty());
        let out = splitter.push(&[0xD9, 0xFF, 0xD8, 0x99]);
        assert_eq!(out, vec![vec![0xFF, 0xD8, 0x10, 0x20, 0x30, 0xFF, 0xD9]]);
        let out2 = splitter.push(&[0xFF, 0xD9]);
        assert_eq!(out2, vec![vec![0xFF, 0xD8, 0x99, 0xFF, 0xD9]]);
    }
}
